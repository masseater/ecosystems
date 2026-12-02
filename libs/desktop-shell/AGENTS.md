# @r_masseater/desktop-shell

This workspace holds what masseater's Tauri desktop apps share. The apps live in their own repositories and use it from npm, and the Rust crates through a git dependency on this repository pinned to a commit.

- `native/desktop-shell` is the Rust crate with the window and app behavior, the access token the apps share to serve MCP on the user's own PC, and the local MCP server behind a bearer token.
- `native/media-notes` is the Rust side shared by apps that mark and comment on ranges of media. Its `protocol.rs` is generated from `src/shared/api/media-protocol.ts` by `vp run codegen`, and `codegen:check` fails when it is stale.
- The screen's OpenTelemetry exporters are passed as processors, because the SDK's own exporter settings accept only http and https URLs and the `otlp` scheme is `otlp://localhost` outside Windows.
- A batch from the screen above 4 MiB is refused, and so is every batch once its file has passed 64 MiB, until the next start. A failed send to the telemetry endpoint is dropped; the files stay the full record.
- The apps built on it are tools to make creative work with an AI: a person marks or comments on a range of media, and an MCP built into the app lets the AI read it. The point is to teach the AI the owner's taste by using other people's works, not to have an AI review a rendered frame. Keep plain text comments out of it, because FrameJam already does that.
