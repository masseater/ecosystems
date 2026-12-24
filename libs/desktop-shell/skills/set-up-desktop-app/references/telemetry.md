# Telemetry files and forwarding

The telemetry plugin that `desktop_shell::builder` registers records the app's own spans and the screen's spans and logs.

## Where the records are

- Folder: `<app_log_dir>/telemetry/`, where `app_log_dir` is Tauri's log folder of the app's `identifier`.
- `traces.jsonl` holds one OTLP JSON batch per line: the Rust spans, written by the batch exporter, and the batches the screen posts to `otlp://…/v1/traces`.
- `logs.jsonl` holds the batches the screen posts to `otlp://…/v1/logs`. Rust `log` records go to the log plugin's own files, not here.
- The Rust spans kept are those at INFO and above from every crate, and every level from `tauri` and `tauri_runtime_wry`. A `debug_span!` of the app is not recorded.
- When a file has grown past 64 MiB, the next write renames it to `traces.1.jsonl` or `logs.1.jsonl`, replacing the previous `.1` file, and begins a new one.
- The service name of the Rust spans is the app's `identifier`; the screen's is the name passed to `startScreenTelemetry`.

## When the screen's telemetry is refused

- A screen batch larger than 4 MiB is answered 413 and not written; a body that is not JSON is answered 400.
- Paths other than `/v1/traces` and `/v1/logs` are answered 404, so metrics are not recorded.

## Forwarding

Every line written is also sent, about once a minute, once 1 MiB has gathered, and when the app exits, as `application/x-ndjson` to `<url>/v1/traces` or `<url>/v1/logs`.

- `url` is `TELEMETRY_URL` from the environment of the running app, else `TELEMETRY_URL` at build time, else `https://telemetry.masseater.dev`. A trailing slash is removed.
- `TELEMETRY_API_KEY` (runtime first, then build time) is sent as `authorization: Bearer <key>` when set.
- On exit the app waits at most 3 seconds for the last send.
- A failed send is dropped without a retry; the files stay the full record. There is no setting that turns forwarding off, so point `TELEMETRY_URL` at your own collector when the default must not receive the app's telemetry.

## Following one command across the screen and Rust

The screen's fetch instrumentation adds `traceparent` to requests on the `ipc` scheme, and `traced_commands` opens an `ipc.invoke` span with `cmd` set to the command name as the child of that trace. When a command runs inside another Rust span, `ipc.invoke` keeps the screen's parent and links to the Rust one. Search `traces.jsonl` for the trace id of the screen span to find the command's span and its children.
