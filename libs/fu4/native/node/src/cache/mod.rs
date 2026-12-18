use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex, PoisonError};

use fu4_core::{
    CacheDependency, DependencyKind, blake3_hex as core_blake3_hex, code_digest, lookup_file,
    store_file,
};
use napi::JsString;
use napi::bindgen_prelude::Result;
use napi_derive::napi;
use rayon::prelude::*;
use tracing::info_span;

use napi_telemetry as telemetry;

const NODE_BUILD_ID: &str = env!("FU4_NODE_BUILD_ID");

static CODE_DIGESTS: LazyLock<Mutex<HashMap<PathBuf, String>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[napi(object)]
pub struct CacheLookupRequest {
    pub path: String,
    pub config: String,
}

#[napi(object)]
pub struct CacheLookupInput {
    pub cache_dir: String,
    pub root: String,
    pub build_digest: String,
    pub requests: Vec<CacheLookupRequest>,
    pub traceparent: Option<String>,
}

#[napi(object)]
pub struct CacheLookupResult {
    pub key: Option<String>,
    pub diagnostics_json: Option<String>,
}

#[napi(object)]
pub struct CacheDependencyInput {
    pub path: String,
    pub kind: String,
    pub present: bool,
    pub hash: Option<String>,
}

#[napi(object)]
pub struct CacheStoreEntry {
    pub key: String,
    pub diagnostics_json: String,
    pub dependencies: Vec<CacheDependencyInput>,
}

#[napi(object)]
pub struct CacheStoreInput {
    pub cache_dir: String,
    pub entries: Vec<CacheStoreEntry>,
    pub traceparent: Option<String>,
}

#[napi]
#[must_use]
pub fn build_digest(code_dir: String) -> String {
    let dir = PathBuf::from(code_dir);
    let mut digests = CODE_DIGESTS.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(existing) = digests.get(&dir) {
        return existing.clone();
    }
    let computed = code_digest(NODE_BUILD_ID, &dir);
    digests.insert(dir, computed.clone());
    computed
}

#[napi]
pub fn blake3_hex(text: JsString) -> Result<String> {
    let utf8 = text.into_utf8()?;
    Ok(core_blake3_hex(utf8.as_str()?))
}

#[napi]
#[must_use]
pub fn lookup_cache(input: CacheLookupInput) -> Vec<CacheLookupResult> {
    telemetry::init("fu4", env!("CARGO_PKG_VERSION"));
    let span = info_span!("fu4.cache.lookup", "fu4.files" = input.requests.len());
    telemetry::adopt(&span, input.traceparent.as_deref());
    let _entered = span.enter();
    let cache_dir = PathBuf::from(input.cache_dir);
    let root = PathBuf::from(input.root);
    let build = input.build_digest;
    input
        .requests
        .into_par_iter()
        .map(|request| {
            let outcome = lookup_file(&cache_dir, &root, &build, &request.config, &request.path);
            CacheLookupResult {
                key: outcome.key,
                diagnostics_json: outcome.diagnostics_json,
            }
        })
        .collect()
}

fn into_dependency(input: CacheDependencyInput) -> Option<CacheDependency> {
    let kind = match input.kind.as_str() {
        "exists" => DependencyKind::Exists,
        "read" => DependencyKind::Read,
        _ => return None,
    };
    Some(CacheDependency {
        path: input.path,
        kind,
        present: input.present,
        hash: input.hash,
    })
}

#[napi]
pub fn store_cache(input: CacheStoreInput) {
    telemetry::init("fu4", env!("CARGO_PKG_VERSION"));
    let span = info_span!("fu4.cache.store", "fu4.files" = input.entries.len());
    telemetry::adopt(&span, input.traceparent.as_deref());
    let _entered = span.enter();
    let cache_dir = PathBuf::from(input.cache_dir);
    input.entries.into_par_iter().for_each(|entry| {
        let dependencies: Vec<CacheDependency> = entry
            .dependencies
            .into_iter()
            .filter_map(into_dependency)
            .collect();
        store_file(
            &cache_dir,
            &entry.key,
            &entry.diagnostics_json,
            dependencies,
        );
    });
}
