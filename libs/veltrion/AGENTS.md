# @r_masseater/veltrion

This workspace turns one remote MCP server into a standalone CLI. The Rust crate in `native/cli` is the whole program: `veltrion wrap` appends the server's name, URL and credential variable names to a copy of its own executable, and that copy speaks MCP over Streamable HTTP with rmcp. The TypeScript in `src` and `bin` only starts the executable of the host OS and builds and checks the release files.

- Keep secrets out of the wrapped executable: `wrap` stores environment variable names and never reads their values. At run time the values go to the server unchanged and never appear in output.
- Send requests only to the configured host. A redirect to another host stops the command and prints only that host.
- Every message ends with the next command to run. Do not print the server URL, header values or the query string.
- A wrapped macOS executable must pass `codesign --verify --strict`: the settings sit inside `__LINKEDIT` (`native/cli/src/macho.rs`), and `release:check:macos` checks this on a real Mac.
- `vp run native` builds the executable for the launcher and `vp run cargo-test` runs the Rust tests, including end-to-end tests that run the wrapped CLI in process against an MCP server of each protocol era.
