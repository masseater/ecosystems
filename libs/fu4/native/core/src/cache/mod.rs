use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const CORE_BUILD_ID: &str = env!("FU4_CORE_BUILD_ID");

static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DependencyKind {
    Exists,
    Read,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDependency {
    pub path: String,
    pub kind: DependencyKind,
    pub present: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hash: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheFile {
    diagnostics: Value,
    dependencies: Vec<CacheDependency>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LookupOutcome {
    pub key: Option<String>,
    pub diagnostics_json: Option<String>,
}

fn update_part(hasher: &mut blake3::Hasher, bytes: &[u8]) {
    hasher.update(&(bytes.len() as u64).to_le_bytes());
    hasher.update(bytes);
}

#[must_use]
pub fn blake3_hex(text: &str) -> String {
    blake3::hash(text.as_bytes()).to_hex().to_string()
}

#[must_use]
pub fn cache_key(
    build_digest: &str,
    config_serialized: &str,
    relative_path: &str,
    file_text: &str,
) -> String {
    let mut hasher = blake3::Hasher::new();
    update_part(&mut hasher, build_digest.as_bytes());
    update_part(&mut hasher, config_serialized.as_bytes());
    update_part(&mut hasher, relative_path.as_bytes());
    update_part(&mut hasher, file_text.as_bytes());
    hasher.finalize().to_hex().to_string()
}

fn is_ignored_dir(name: &str) -> bool {
    matches!(
        name,
        "fixtures" | "node_modules" | ".git" | "tests" | "target"
    )
}

fn is_ignored_file(name: &str) -> bool {
    name.contains(".test.")
}

fn collect_code_files(root: &Path, current: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = std::fs::read_dir(current) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if path.is_dir() {
            if !is_ignored_dir(&name) {
                collect_code_files(root, &path, out);
            }
        } else if !is_ignored_file(&name)
            && let Ok(relative) = path.strip_prefix(root)
        {
            let normalized = relative.to_string_lossy().replace('\\', "/");
            out.push((normalized, path));
        }
    }
}

#[must_use]
pub fn code_digest(node_build_id: &str, code_dir: &Path) -> String {
    let mut hasher = blake3::Hasher::new();
    update_part(&mut hasher, CORE_BUILD_ID.as_bytes());
    update_part(&mut hasher, node_build_id.as_bytes());
    let mut files = Vec::new();
    collect_code_files(code_dir, code_dir, &mut files);
    files.sort_by(|left, right| left.0.cmp(&right.0));
    for (relative, full) in files {
        if let Ok(bytes) = std::fs::read(&full) {
            update_part(&mut hasher, relative.as_bytes());
            update_part(&mut hasher, &bytes);
        }
    }
    hasher.finalize().to_hex().to_string()
}

fn dependency_matches(root: &Path, dependency: &CacheDependency) -> bool {
    let target = root.join(&dependency.path);
    match dependency.kind {
        DependencyKind::Exists => target.exists() == dependency.present,
        DependencyKind::Read => match std::fs::read_to_string(&target) {
            Ok(text) => {
                dependency.present && dependency.hash.as_deref() == Some(blake3_hex(&text).as_str())
            }
            Err(_) => !dependency.present,
        },
    }
}

#[must_use]
pub fn lookup_file(
    cache_dir: &Path,
    root: &Path,
    build_digest: &str,
    config_serialized: &str,
    relative_path: &str,
) -> LookupOutcome {
    let Ok(file_text) = std::fs::read_to_string(root.join(relative_path)) else {
        return LookupOutcome {
            key: None,
            diagnostics_json: None,
        };
    };
    let key = cache_key(build_digest, config_serialized, relative_path, &file_text);
    let cache_path = cache_dir.join(format!("{key}.json"));
    let Some(stored) = std::fs::read(&cache_path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<CacheFile>(&bytes).ok())
    else {
        return LookupOutcome {
            key: Some(key),
            diagnostics_json: None,
        };
    };
    if !stored
        .dependencies
        .iter()
        .all(|dependency| dependency_matches(root, dependency))
    {
        return LookupOutcome {
            key: Some(key),
            diagnostics_json: None,
        };
    }
    let diagnostics_json = serde_json::to_string(&stored.diagnostics).ok();
    LookupOutcome {
        key: Some(key),
        diagnostics_json,
    }
}

pub fn store_file(
    cache_dir: &Path,
    key: &str,
    diagnostics_json: &str,
    dependencies: Vec<CacheDependency>,
) {
    let Ok(diagnostics) = serde_json::from_str::<Value>(diagnostics_json) else {
        return;
    };
    let stored = CacheFile {
        diagnostics,
        dependencies,
    };
    let Ok(bytes) = serde_json::to_vec(&stored) else {
        return;
    };
    if std::fs::create_dir_all(cache_dir).is_err() {
        return;
    }
    let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let file = cache_dir.join(format!("{key}.json"));
    let partial = cache_dir.join(format!("{key}.{}.{sequence}.tmp", std::process::id()));
    if std::fs::write(&partial, bytes).is_ok() {
        if std::fs::rename(&partial, &file).is_err() {
            let _ = std::fs::remove_file(&partial);
        }
    } else {
        let _ = std::fs::remove_file(&partial);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        CacheDependency, DependencyKind, blake3_hex, cache_key, code_digest, lookup_file,
        store_file,
    };

    #[test]
    fn cache_key_changes_when_any_component_changes() {
        let base = cache_key("build-a", "cfg-a", ".github/workflows/ci.yml", "on: push\n");
        assert_ne!(
            base,
            cache_key("build-b", "cfg-a", ".github/workflows/ci.yml", "on: push\n")
        );
        assert_ne!(
            base,
            cache_key("build-a", "cfg-b", ".github/workflows/ci.yml", "on: push\n")
        );
        assert_ne!(
            base,
            cache_key(
                "build-a",
                "cfg-a",
                ".github/workflows/other.yml",
                "on: push\n"
            )
        );
        assert_ne!(
            base,
            cache_key(
                "build-a",
                "cfg-a",
                ".github/workflows/ci.yml",
                "on: pull_request\n"
            )
        );
    }

    #[test]
    fn code_digest_tracks_source_files_and_skips_fixtures_and_tests() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::write(root.join("lint.ts"), "export const v = 1;\n").unwrap();
        std::fs::create_dir_all(root.join("fixtures")).unwrap();
        std::fs::write(root.join("fixtures/a.yml"), "on: push\n").unwrap();
        std::fs::write(root.join("lint.test.ts"), "test('a', () => {});\n").unwrap();

        let initial = code_digest("node-a", root);
        std::fs::write(root.join("fixtures/a.yml"), "on: workflow_dispatch\n").unwrap();
        std::fs::write(root.join("lint.test.ts"), "test('b', () => {});\n").unwrap();
        assert_eq!(code_digest("node-a", root), initial);

        std::fs::write(root.join("lint.ts"), "export const v = 2;\n").unwrap();
        assert_ne!(code_digest("node-a", root), initial);
        assert_ne!(code_digest("node-b", root), code_digest("node-a", root));
    }

    #[test]
    fn lookup_and_store_validate_local_dependencies_and_write_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let cache_dir = root.join("node_modules/.cache/fu4/lint");
        std::fs::create_dir_all(root.join(".github/workflows")).unwrap();
        std::fs::write(root.join(".github/workflows/ci.yml"), "on: push\n").unwrap();
        std::fs::write(root.join("notes.txt"), "hello").unwrap();

        let first = lookup_file(&cache_dir, root, "build", "cfg", ".github/workflows/ci.yml");
        assert!(first.diagnostics_json.is_none());
        let key = first.key.unwrap();

        store_file(
            &cache_dir,
            &key,
            r#"[{"path":".github/workflows/ci.yml","line":1,"column":1,"rule":"r","message":"m","severity":"error"}]"#,
            vec![
                CacheDependency {
                    path: "notes.txt".to_owned(),
                    kind: DependencyKind::Read,
                    present: true,
                    hash: Some(blake3_hex("hello")),
                },
                CacheDependency {
                    path: "dist/index.js".to_owned(),
                    kind: DependencyKind::Exists,
                    present: false,
                    hash: None,
                },
            ],
        );

        let entries: Vec<_> = std::fs::read_dir(&cache_dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(entries, [format!("{key}.json")]);

        let hit = lookup_file(&cache_dir, root, "build", "cfg", ".github/workflows/ci.yml");
        assert!(hit.diagnostics_json.is_some());

        std::fs::write(root.join("notes.txt"), "changed").unwrap();
        let after_read_change =
            lookup_file(&cache_dir, root, "build", "cfg", ".github/workflows/ci.yml");
        assert!(after_read_change.diagnostics_json.is_none());

        std::fs::write(root.join("notes.txt"), "hello").unwrap();
        assert!(
            lookup_file(&cache_dir, root, "build", "cfg", ".github/workflows/ci.yml")
                .diagnostics_json
                .is_some()
        );

        std::fs::create_dir_all(root.join("dist")).unwrap();
        std::fs::write(root.join("dist/index.js"), "export {};\n").unwrap();
        let after_exists_change =
            lookup_file(&cache_dir, root, "build", "cfg", ".github/workflows/ci.yml");
        assert!(after_exists_change.diagnostics_json.is_none());
    }
}
