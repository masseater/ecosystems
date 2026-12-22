# @r_masseater/tarquelo

This workspace keeps the Rust and C# sides of masseater's apps on the types that their TypeScript side defines.

- A user names the types and the file. Everything else about a generated file, such as its header, its directory, writing it and checking it, stays behind `generates`.
- A new language is a new function next to `rust` and `csharp` that takes `output`, `types` and `constants`.
- `conformance/` is a Rust crate that proves the generated Rust against serde. After a change of the generated Rust, update its `protocol.rs` by running the tests with `-u`, then run `cargo test -p tarquelo-conformance`.
- Load `quicktype-core` and `@vscode/tree-sitter-wasm` only when an output needs them, so that a user of one language installs one of them.
