# @r_masseater/veltrion

This workspace turns one remote MCP server into a standalone CLI. The Rust crate in `native/cli` is the whole program: `veltrion wrap` appends the server's name, URL and credential variable names to a copy of its own executable, and that copy speaks MCP over Streamable HTTP itself. It takes only TLS, HTTP/1.1 and SHA-256 from crates, and `rmcp` is a development dependency that plays the server in the tests. The TypeScript in `src` and `bin` only starts the executable of the host OS and builds and checks the release files.

- Keep secrets out of the wrapped executable: `wrap` stores environment variable names and never reads their values. At run time the values go to the server unchanged and never appear in output.
- Send requests only to the configured host. A redirect to another host stops the command and prints only that host.
- Every message ends with the next command to run. Do not print the server URL, header values or the query string.
- A wrapped macOS executable must pass `codesign --verify --strict`: the settings sit inside `__LINKEDIT` (`native/cli/src/macho.rs`), and `release:check:macos` checks this on a real Mac.
- `vp run native` builds the executable for the launcher and `vp run cargo-test` runs the Rust tests, including end-to-end tests that run the wrapped CLI in process against an MCP server of each protocol era.
- `native/cli/src/replay.jsonl` holds what a server answers and what the wrapped CLI must then send, print and return, and `replay.rs` plays it in process, without a socket or a clock. A change of behavior changes the recorded cases it affects, in the same commit.
- Randomized tests take their inputs from `native/cli/src/random.rs`, with fixed seeds, so a failure repeats.
- Release builds set `AWS_LC_SYS_NO_JITTER_ENTROPY`, so that aws-lc takes its seed from the operating system and `rdrand` or `rndr` instead of measuring CPU jitter for 40 ms at the start of each command that opens TLS.
- `native/cli/src/socket.rs` opens its own TCP connections to acknowledge each packet at once on Linux. Without that, a server that leaves Nagle's algorithm on, which rmcp servers do, adds 40 ms to each streamed answer.
