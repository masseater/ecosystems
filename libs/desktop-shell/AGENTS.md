# @r_masseater/desktop-shell

This workspace holds what masseater's Tauri desktop apps share. The apps live in their own repositories and use it from npm, and the Rust crates through a git dependency on this repository pinned to a commit.

- `native/desktop-shell` is the Rust crate with the window and app behavior, the access token the apps share to serve MCP on the user's own PC, and the local MCP server behind a bearer token.
- `native/media-notes` is the Rust side shared by apps that mark and comment on ranges of media. Its `protocol.rs` is generated from `src/shared/api/media-protocol.ts` by `vp run codegen`, and `codegen:check` fails when it is stale.
- `./telemetry` starts the OpenTelemetry Browser SDK in a screen, `./vite` holds the Vite settings and tasks of a Tauri app, `./media-notes` holds the media-notes screen parts and `./media-notes/protocol` their types.
- The commands `bundle-collect`, `updater-feed` and `updater-key` are the release steps of a Tauri app. `bundle-collect` copies Tauri bundles into `release-assets/`, `updater-feed` writes the updater feed after the GitHub Release exists, and `updater-key` makes the signing key. Publishing itself goes through `msch publish`.

This workspace holds the window and app behavior shared by the Tauri desktop apps.

It also holds the access token the desktop apps share to serve MCP on the user's own PC, and the local MCP server behind a bearer token.

Every app built on it records traces in `telemetry/traces.jsonl` in the app's log folder, one OTLP JSON batch per line, the format the OpenTelemetry Collector file exporter writes. Tauri's own tracing gives a span for each IPC command, window and protocol request without code in the app. Spans from the app's code at info level and above go to the same file. The screen sends OTLP/HTTP JSON to `otlp://localhost/v1/traces` and `/v1/logs` (`http://otlp.localhost/...` on Windows), and screen logs go to `telemetry/logs.jsonl`. desktop-telemetry starts the sending in each screen, and the app needs `otlp: http://otlp.localhost` in its `connect-src`. Every desktop app adds `telemetry_plugin()`, through `builder` or by hand, and wraps its invoke handler in `traced_commands`, which starts an `ipc.invoke` span in the trace named by the request's `traceparent` header and links it to Tauri's own IPC span. When a file passes 64 MiB, the next start moves it to `traces.1.jsonl` or `logs.1.jsonl`. A batch from the screen above 4 MiB is refused, and so is every batch from the screen once its file has passed 64 MiB, until that next start. Every line written to either file is also sent to `https://telemetry.masseater.dev/v1/traces` or `/v1/logs`, gathered into one request per signal per minute on a background thread. `TELEMETRY_URL` and `TELEMETRY_API_KEY`, at run time or at build time, change the destination or add a key. A failed send is dropped; the files stay the full record.

Apps check for an update when they start. When one is found, they download it, ask the user, then install it and restart. Each app needs `plugins.updater` in `tauri.conf.json` with its public key and the feed `https://github.com/<owner>/<repository>/releases/download/<name>-updater/latest.json` of the repository that releases it, plus `createUpdaterArtifacts` in `tauri.release.conf.json`. The `updater-key` task makes the signing key in the `<name>-release` environment and prints the public key. Publishing then writes the feed with `updater-feed`.

The apps built on it are tools to make creative work with an AI: a person marks or comments on a range of media, and an MCP built into the app lets the AI read it. The point of such a tool is to teach the AI the owner's taste by using other people's works, not to have an AI review a rendered frame. Keep plain text comments out of it, because FrameJam already does that.

## Telemetry in the screen

Call `startScreenTelemetry` with the screen's service name before the app renders. It records page loads, navigations, clicks, every `fetch` including Tauri IPC calls, Web Vitals, long animation frames and unhandled errors, and sends them to the shell's `otlp` scheme. IPC calls carry a `traceparent` header, and `traced_commands` continues that trace in Rust, so a click, its IPC call and the Rust command land in one trace. Provide `OtelTracer.layerGlobal` from `@effect/opentelemetry` to an Effect runtime to make its spans OpenTelemetry spans of the same SDK. The SDK's own exporter settings accept only http and https URLs, and the `otlp` scheme is `otlp://localhost` outside Windows, so the exporters are passed as processors.

## Media notes

Each app's page lays out the media-notes parts and adds the form and list for the notes it saves.

## Cargo patches

Tauri needs the `proc-macro-crate` and `tauri-macros` patches in the root `Cargo.toml`. A repository that depends on these crates needs the same `[patch.crates-io]` entries, because a patch only applies from the workspace root.
