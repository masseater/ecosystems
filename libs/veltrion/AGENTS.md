# @r_masseater/veltrion

This workspace turns one remote MCP server into a standalone CLI. The program exists twice while it moves from Rust to Blood and back: the Blood package in `native/blood` is what Linux and macOS run, and the Rust crate in `native/cli` is what Windows runs. Both end up as the Rust crate. `veltrion wrap` appends the server's name, URL and credential variable names to a copy of its own executable, and that copy speaks MCP over Streamable HTTP. The Blood program gets TLS and SHA-256 from rustls and aws-lc through `native/tls`, a static library that `bin/build-native.ts` builds and copies beside it first, because Blood's own cryptography is unaudited. The TypeScript in `src` and `bin` only starts the executable of the host OS and builds and checks the release files.

- Keep secrets out of the wrapped executable: `wrap` stores environment variable names and never reads their values. At run time the values go to the server unchanged and never appear in output.
- Send requests only to the configured host. A redirect to another host stops the command and prints only that host.
- Every message ends with the next command to run. Do not print the server URL, header values or the query string.
- A wrapped macOS executable must pass `codesign --verify --strict`: the settings sit inside `__LINKEDIT` (`native/cli/src/macho.rs`), and `release:check:macos` checks this on a real Mac.
- `vp run native` builds the executable for the launcher and `vp run cargo-test` runs the Rust tests, including end-to-end tests that run the wrapped CLI in process against an MCP server of each protocol era.
- `native/cli/src/replay.jsonl` holds the output, exit code and requests that the Rust program gave for each case before the move, and `replay.rs` checks the executable of the host against them. Change both programs together with the recorded cases they affect.
- `vp run blood-test` runs the property tests of the Blood package. To search longer than the 8 seeds of a normal run, use `blood test --fuzz 2000` in `native/blood`.
- Release builds set `AWS_LC_SYS_NO_JITTER_ENTROPY`, so that aws-lc takes its seed from the operating system and `rdrand` or `rndr` instead of measuring CPU jitter for 40 ms at the start of each command that opens TLS.
