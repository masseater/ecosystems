---
name: build-tauri-app
description: >
  Use when building or releasing a Tauri desktop app on @r_masseater/masseater-utils/desktop-shell: the Rust
  crate and its cargo patches, the Vite settings, telemetry from the screen and from Rust, the
  updater and its signing key, the release commands, and the media-notes parts.
metadata:
  type: core
  library: "@r_masseater/masseater-utils"
sources:
  - src/**
  - bin/**
  - native/**
  - README.md
---

# build-tauri-app

desktop-shell holds what every Tauri app of the owner shares: the window and app behavior, telemetry, the updater, the local MCP server and the release commands.

## Setup

```sh
vp add @r_masseater/masseater-utils
```

The Rust crates ship inside the npm package, so the app's `src-tauri/Cargo.toml` reads them from the app's `node_modules` and they move with the npm version:

```toml
[dependencies]
desktop-shell = { path = "../node_modules/@r_masseater/masseater-utils/native/desktop-shell" }
```

The crates take `version`, `edition`, `rust-version`, `repository` and `lints` from the app's workspace, so the root `Cargo.toml` defines `[workspace.package]` and `[workspace.lints]`.

Tauri needs the `proc-macro-crate` and `tauri-macros` patches of the root `Cargo.toml` of masseater/ecosystems. A patch applies only from the workspace root, so copy the same `[patch.crates-io]` entries and the patched crates into the app's repository.

## Telemetry

Every app records traces in `telemetry/traces.jsonl` in the app's log folder, one OTLP JSON batch per line, and screen logs in `telemetry/logs.jsonl`. Add `telemetry_plugin()`, through `builder` or by hand, and wrap the invoke handler in `traced_commands`, which continues the trace of the request's `traceparent` header in Rust.

Call `startScreenTelemetry` from `@r_masseater/masseater-utils/desktop-shell/telemetry` with the screen's service name before the app renders. It records page loads, navigations, clicks, every `fetch` including Tauri IPC calls, Web Vitals, long animation frames and unhandled errors, and sends them to the shell's `otlp` scheme. Put `otlp: http://otlp.localhost` in the app's `connect-src`. Provide `OtelTracer.layerGlobal` from `@effect/opentelemetry` to make Effect spans part of the same traces.

Every line written to either file is also sent to `https://telemetry.masseater.dev`, gathered into one request per signal per minute. `TELEMETRY_URL` and `TELEMETRY_API_KEY`, at run time or at build time, change the destination or add a key. A file over 64 MiB moves to `traces.1.jsonl` or `logs.1.jsonl` at the next start.

## Updates and releases

Apps check for an update when they start, download it, ask the user, then install it and restart. Each app needs `plugins.updater` in `tauri.conf.json` with its public key and the feed `https://github.com/<owner>/<repository>/releases/download/<name>-updater/latest.json`, plus `createUpdaterArtifacts` in `tauri.release.conf.json`.

`tauriReleaseTasks()` of `desktop-shell/vite` adds the tasks that run the release commands, and `bundleCollect(kinds)` gives the command for a task of your own:

- `vp run updater-key` makes the signing key in the `<name>-release` environment and prints the public key.
- `bundleCollect(["nsis"])` copies the Tauri bundles into `release-assets/`.
- `vp run release:publish` writes the updater feed after the GitHub Release exists.

## Media notes

Apps that mark and comment on ranges of media use `@r_masseater/masseater-utils/desktop-shell/media-notes` for the screen parts, `@r_masseater/masseater-utils/desktop-shell/media-notes/protocol` for the types, and the `media-notes` crate for the Rust side. Each app's page lays out the parts and adds the form and list for the notes it saves.
