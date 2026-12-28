use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};

use aws_lc_rs::digest::{SHA256, digest};
use percent_encoding::percent_decode_str;

use crate::fail::Fail;
use crate::io::{say, written};
use crate::json::Text;
use crate::listings::{not_offered, read_bytes};
use crate::model::{GotSkill, Page, Skill, SkillFile};
use crate::refusal::Fields;
use crate::session::Session;
use crate::synced::Synced;
use crate::tools::first_line;

fn matches(entry: &SkillFile, bytes: &[u8]) -> bool {
    let hash = digest(&SHA256, bytes);
    let hex = |byte: &u8| {
        [byte >> 4, byte & 15].map(|digit| char::from_digit(digit.into(), 16).unwrap_or_default())
    };
    let wanted = entry.digest.strip_prefix("sha256:");
    entry.size == bytes.len() as u64
        && wanted.is_some_and(|wanted| wanted.chars().eq(hash.as_ref().iter().flat_map(hex)))
}

fn safe_relative(relative: &str) -> Option<PathBuf> {
    let decoded = percent_decode_str(relative).decode_utf8().ok()?;
    let path = PathBuf::from(decoded.as_ref());
    let normal = path
        .components()
        .all(|component| matches!(component, Component::Normal(_)));
    (normal && !relative.is_empty()).then_some(path)
}

fn directory_of(dir: &Path, name: &str) -> Option<PathBuf> {
    safe_relative(name)
        .filter(|path| path.components().count() == 1)
        .map(|path| dir.join(path))
}

fn all(session: &mut Session<'_>, cli: &str) -> Result<Vec<Skill>, Fail> {
    if session.server.offers.skills().is_none() {
        return Err(not_offered(cli, "skills (io.modelcontextprotocol/skills)"));
    }
    let mut found = Vec::new();
    session.pages("skills/list", &format!("{cli} tools"), |answer| {
        let page: Page<'_, Skill> = answer.read()?;
        found.extend(page.items);
        Ok(page.next.map(Text::into_owned))
    })?;
    Ok(found)
}

fn manifest(session: &mut Session<'_>, cli: &str, skill: &Skill) -> Result<Skill, Fail> {
    let fields = Fields::from_iter([("uri".to_owned(), skill.uri.as_str().into())]);
    session.asked("skills/get", fields, &format!("{cli} skills"), |answer| {
        answer.read::<GotSkill>().map(|found| found.skill)
    })
}

fn verified(
    session: &mut Session<'_>,
    entry: &SkillFile,
    reading: &str,
    checking: &str,
) -> Result<Vec<u8>, Fail> {
    let bytes = read_bytes(session, &entry.uri, reading)?;
    if matches(entry, &bytes) {
        return Ok(bytes);
    }
    Err(Fail::new(
        format!(
            "{} does not match its size and digest in skills/get.",
            entry.uri
        ),
        checking,
    ))
}

type Files = Vec<(PathBuf, Vec<u8>)>;

fn verified_files(
    session: &mut Session<'_>,
    cli: &str,
    skill: &Skill,
) -> Result<Option<Files>, Fail> {
    let name = &skill.frontmatter.name;
    let full = manifest(session, cli, skill)?;
    let Some(entries) = full.files() else {
        return Ok(None);
    };
    let next = format!("{cli} skills {name}");
    let refused = |what: &str| {
        Fail::new(
            format!("Skill {name} lists {what}."),
            format!("{cli} skills"),
        )
    };
    let mut files = Vec::new();
    for entry in entries {
        let relative = entry
            .uri
            .strip_prefix(full.directory())
            .ok_or_else(|| refused("a file outside its directory"))?;
        let path = safe_relative(relative).ok_or_else(|| refused("an unsafe path"))?;
        files.push((path, verified(session, entry, &next, &next)?));
    }
    Ok(Some(files))
}

fn list(session: &mut Session<'_>, cli: &str, out: &mut dyn Write) -> Result<(), Fail> {
    for skill in all(session, cli)? {
        let about = &skill.frontmatter;
        say!(out, "{}\n  {}", about.name, first_line(&about.description));
        if let Some(entries) = skill.files() {
            let base = skill.directory();
            let files: Vec<&str> = entries
                .iter()
                .map(|entry| entry.uri.strip_prefix(base).unwrap_or(&entry.uri))
                .collect();
            say!(out, "  files: {}", files.join(", "));
        }
    }
    say!(
        out,
        "\nNext: {cli} skills <name>   or   {cli} skills --sync <dir>"
    );
    Ok(())
}

fn show(
    session: &mut Session<'_>,
    cli: &str,
    name: &str,
    wanted: &str,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    let next = format!("{cli} skills");
    let found = all(session, cli)?;
    let skill = found
        .iter()
        .find(|skill| skill.frontmatter.name == name)
        .ok_or_else(|| Fail::new(format!("No skill named `{name}`."), &next))?;
    let full = manifest(session, cli, skill)?;
    let entries = full.files().ok_or_else(|| {
        Fail::new(
            format!("Skill {name} is dynamic and has no digests to check."),
            &next,
        )
    })?;
    let uri = format!("{}{wanted}", full.directory());
    let entry = entries
        .iter()
        .find(|entry| entry.uri == uri)
        .ok_or_else(|| Fail::new(format!("Skill {name} has no file {wanted}."), &next))?;
    let bytes = verified(session, entry, &next, &format!("{next} {name}"))?;
    written(out.write_all(&bytes))
}

fn held(dir: &Path) -> Option<File> {
    let handle = File::open(dir).ok()?;
    handle.lock().ok()?;
    Some(handle)
}

fn write_failed(path: &Path) -> Fail {
    Fail::bare(format!("Cannot write {}.", path.display()))
}

fn replace(dir: &Path, name: &str, target: &Path, files: &Files) -> Result<(), Fail> {
    let staging = dir.join(format!(".{name}.partial"));
    let _ = fs::remove_dir_all(&staging);
    for (relative, bytes) in files {
        let path = staging.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|_| write_failed(parent))?;
        }
        fs::write(&path, bytes).map_err(|_| write_failed(&path))?;
    }
    if target.exists() {
        fs::remove_dir_all(target).map_err(|_| write_failed(target))?;
    }
    fs::rename(&staging, target).map_err(|_| write_failed(target))
}

fn sync(session: &mut Session<'_>, cli: &str, dir: &Path, out: &mut dyn Write) -> Result<(), Fail> {
    let found = all(session, cli)?;
    fs::create_dir_all(dir).map_err(|_| write_failed(dir))?;
    let _held = held(dir);
    let record = dir.join(format!(".{cli}.synced"));
    let mut synced = Synced::open(&record).map_err(|_| write_failed(&record))?;
    let mut current = Vec::new();
    for skill in &found {
        let name = &skill.frontmatter.name;
        let target = directory_of(dir, name).ok_or_else(|| {
            Fail::new(
                format!("Skill name `{name}` is not a safe directory name."),
                format!("{cli} skills"),
            )
        })?;
        let Some(files) = verified_files(session, cli, skill)? else {
            say!(
                out,
                "{name}: skipped, the server lists no files with digests for it"
            );
            continue;
        };
        synced.expect(name).map_err(|_| write_failed(&record))?;
        replace(dir, name, &target, &files)?;
        current.push(name.clone());
        say!(out, "{name}: {} files", files.len());
    }
    for name in synced.others(&current) {
        if let Some(target) = directory_of(dir, &name).filter(|target| target.is_dir()) {
            fs::remove_dir_all(&target).map_err(|_| write_failed(&target))?;
            say!(out, "{name}: removed, the server no longer offers it");
        }
    }
    synced.keep(&current).map_err(|_| write_failed(&record))?;
    say!(
        out,
        "Synced {} skills into {}.",
        current.len(),
        dir.display()
    );
    Ok(())
}

pub fn run(
    session: &mut Session<'_>,
    cli: &str,
    rest: &[String],
    out: &mut dyn Write,
) -> Result<(), Fail> {
    match rest {
        [] => list(session, cli, out),
        [flag] if flag == "--sync" => Err(Fail::new(
            "--sync needs a directory.",
            format!("{cli} skills"),
        )),
        [flag, dir, ..] if flag == "--sync" => sync(session, cli, Path::new(dir), out),
        [name, path @ ..] => {
            let wanted = path.first().map_or("SKILL.md", String::as_str);
            show(session, cli, name, wanted, out)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::random::repeat;

    #[test]
    fn keeps_skill_paths_inside_the_directory() {
        assert_eq!(safe_relative("SKILL.md"), Some(PathBuf::from("SKILL.md")));
        assert_eq!(
            safe_relative("references/a.md"),
            Some(PathBuf::from("references/a.md"))
        );
        assert_eq!(safe_relative("../x"), None);
        assert_eq!(safe_relative("%2E%2E/x"), None);
        assert_eq!(safe_relative("/etc/passwd"), None);
        assert_eq!(safe_relative(""), None);
    }

    #[test]
    fn never_leaves_the_directory_whatever_the_name() {
        repeat(|random| {
            let name = random.text();
            if let Some(path) = safe_relative(&name) {
                assert!(!path.is_absolute(), "{name:?}");
                assert!(!path.iter().any(|part| part == ".."), "{name:?}");
            }
            if let Some(path) = directory_of(Path::new("in"), &name) {
                assert_eq!(path.parent(), Some(Path::new("in")), "{name:?}");
            }
        });
    }

    #[test]
    fn checks_the_size_and_the_digest() {
        let entry = |digest: &str, size| SkillFile {
            uri: "skill://a/SKILL.md".to_owned(),
            digest: digest.to_owned(),
            size,
        };
        let digest = "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(matches(&entry(digest, 3), b"abc"));
        assert!(!matches(&entry(digest, 4), b"abc"));
        assert!(!matches(&entry(digest, 3), b"abd"));
        assert!(!matches(&entry(&digest.to_uppercase(), 3), b"abc"));
        assert!(!matches(&entry(&digest[..70], 3), b"abc"));
    }
}
