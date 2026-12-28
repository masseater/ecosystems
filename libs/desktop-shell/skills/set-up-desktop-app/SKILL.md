---
name: set-up-desktop-app
description: Use when creating or rewiring a Tauri 2 desktop app on @r_masseater/desktop-shell, the shared shell of masseater's desktop apps. Covers the Rust side (the desktop-shell crate as a path dependency into node_modules, builder with Shell, opening the main window from setup with its capability, tracing every command), the Vite side (tauriAppConfig and tauriAppTasks in vite.config.ts) and starting screen telemetry so screen spans join the Rust traces. Also use when the app fails at startup with a duplicate window label, an updater or telemetry plugin error, or a blank window after a release build. Release builds and updater keys are a separate task, and so are the media-notes screens.
---

# set-up-desktop-app

A desktop app on this package has three parts that must agree with each other: the Rust crate built with `desktop_shell::builder`, the `tauri.conf.json` that the builder reads, and the screen built by Vite. The shell registers the plugins itself, serves the release screen from `http://127.0.0.1:<port>` instead of the bundled `tauri://` page, records telemetry to files, and checks for updates at start.

## Setup

Install the package with the peers the three entries need:

```sh
vp add @r_masseater/desktop-shell @r_masseater/node-repo @r_masseater/quinvaro effect @effect/platform-node-shared @effect/sql-sqlite-node string-width @tauri-apps/api
vp add @opentelemetry/browser-sdk @opentelemetry/browser-instrumentation @opentelemetry/exporter-trace-otlp-http @opentelemetry/exporter-logs-otlp-http @opentelemetry/sdk-trace @opentelemetry/sdk-logs
vp add -D vite-plus @tauri-apps/cli
```

The Rust crates ship inside the npm package under `native/`. Depend on them with a path into `node_modules`, from the app's `src-tauri/Cargo.toml`:

```toml
[dependencies]
desktop-shell = { path = "../node_modules/@r_masseater/desktop-shell/native/desktop-shell" }
tauri = "2"
```

The crates take `version`, `edition`, `repository`, `rust-version` and their lints from the workspace (`version.workspace = true`, `[lints] workspace = true` in their `Cargo.toml`). The Cargo workspace that contains `node_modules` must define `[workspace.package]` with those four keys and a `[workspace.lints]` table, or Cargo stops with an error about inheriting them. Put that workspace at the repository root: the release commands read the bundles from `<git root>/target/release/bundle`.

## Core Patterns

### Build the app with the shell and open the window from setup

```rust
use desktop_shell::{Setup, Shell, builder, open_window, screen_port, traced_commands};

const CAPABILITY: &str = include_str!("../capabilities/default.json");
const PREFERRED_PORT: u16 = 47_231;

#[tauri::command]
fn list_marks() -> Vec<String> {
    Vec::new()
}

pub fn run() {
    let port = screen_port(PREFERRED_PORT).expect("a port for the screen");
    builder(&Shell {
        name: "Sketchbook",
        window: "main",
        port,
    })
    .invoke_handler(traced_commands(tauri::generate_handler![list_marks]))
    .setup(move |app| -> Setup { open_window(app, port, CAPABILITY) })
    .run(tauri::generate_context!())
    .expect("Sketchbook stopped");
}
```

- `screen_port` keeps the preferred port when it is free and takes any free port otherwise. Pass the same `port` to `Shell` and to `open_window`: the builder serves the release screen on `Shell.port`, and `open_window` points the window and its capability at that origin.
- `Shell.window` is the label of the window that a second launch of the app brings to the front. `Shell.name` titles the macOS menu.
- `open_window` builds the first window of `tauri.conf.json` itself. In development (`tauri dev`) it loads `build.devUrl`; in a release build it loads `http://127.0.0.1:<port>` and first grants that origin the permissions of `CAPABILITY` under the identifier `served-screen`.
- `traced_commands` wraps the invoke handler so that each command runs in an `ipc.invoke` span that continues the trace the screen sent with the call.

### Write the tauri.conf.json the shell expects

```json
{
  "productName": "Sketchbook",
  "identifier": "dev.example.sketchbook",
  "build": {
    "devUrl": "http://localhost:1420",
    "frontendDist": "../dist",
    "beforeDevCommand": "vp dev",
    "beforeBuildCommand": "vp run screen"
  },
  "app": {
    "windows": [{ "label": "main", "title": "Sketchbook", "create": false }]
  },
  "plugins": {
    "updater": {
      "pubkey": "<public key printed by the updater-key task>",
      "endpoints": [
        "https://github.com/<owner>/<repo>/releases/download/<package name>-updater/latest.json"
      ]
    }
  }
}
```

- `"create": false` on the first window is required: Tauri creates every window with `create` left at `true` before the app's setup runs, and `open_window` then fails with ``a webview with label `main` already exists``.
- The label is the `Shell.window` value and appears in the capability's `windows`.
- The builder always registers the updater plugin, also in development. Its configuration needs `pubkey`, so a missing `plugins.updater` stops the app at startup with a plugin initialization error for `updater`. Until the first release key exists, a placeholder string lets the app start; the shell checks for updates only in release builds.

The capability file `src-tauri/capabilities/default.json` is the one passed as `CAPABILITY`:

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": ["core:default"]
}
```

### Configure Vite from the shell

```ts
import { tauriAppConfig, tauriAppTasks, tauriCargoTest } from "@r_masseater/desktop-shell/vite";
import { Option } from "effect";
import { defineConfig } from "vite-plus";

export default defineConfig({
  ...tauriAppConfig({ devPort: 1420, viewport: Option.none() }),
  run: {
    tasks: {
      ...tauriAppTasks(),
      "cargo-test": tauriCargoTest({ crate: "sketchbook", input: [{ auto: true }] }),
    },
  },
});
```

- `devPort` must be the port of `build.devUrl`. The config sets `strictPort`, so Vite stops when the port is taken instead of moving to one that Tauri does not load.
- `tauriAppConfig` keeps Vite from watching `src-tauri/` and adds no plugin: the screen is an Effect UI app, drawn with `h` builders and the parts of `@r_masseater/dorvelin`, so it needs no JSX or CSS plugin. With `viewport: Option.some({ width: 1280, height: 800 })` it also returns the Vitest browser settings that make screenshots the same on every machine; a `test` key written after the spread replaces them.
- `tauriAppTasks()` adds the `screen` task (`vp build`), which `beforeBuildCommand` runs. `tauriCargoTest` runs `cargo test -p <crate> --locked` with a cache that ignores `src-tauri/gen`, `src-tauri/target` and `src-tauri/permissions`.

### Start screen telemetry before the screen renders

```ts
import { startScreenTelemetry } from "@r_masseater/desktop-shell/telemetry";
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";

import { App } from "./app.ts";

startScreenTelemetry("sketchbook-screen");

Layer.suspend(() => BrowserHost.mount(App, {}, document.getElementById("app")!)).pipe(
  Layer.launch,
  Effect.runFork,
);
```

`startScreenTelemetry` starts the OpenTelemetry Browser SDK with the document-load, navigation, user-action, fetch, web-vitals, long-animation-frame and errors instrumentations. It sends spans and logs to the `otlp` scheme that the shell's telemetry plugin answers, and adds a `traceparent` header to command calls so the Rust `ipc.invoke` span continues the screen's trace. Call it before the first command call, or the calls made earlier carry no trace.

## Common Mistakes

### HIGH: leaving the first window to Tauri

Wrong: the first window of `tauri.conf.json` without `"create": false`, or opening it with `WebviewWindowBuilder` in setup. Tauri builds it before setup and `open_window` fails with ``a webview with label `main` already exists``; a window built by hand gets no served origin and no capability for it, so a release build shows a blank or permission-less screen. Leave `"create": false` and call `open_window` ([serve_screen](../../native/desktop-shell/src/serve_screen/mod.rs)).

### HIGH: registering a plugin the shell already registers

`builder` registers single-instance, the telemetry plugin, log, dialog, updater, the update prompt, window-state and prevent-default. Tauri replaces a plugin registered again under the same name, so `.plugin(tauri_plugin_log::Builder::new().build())` after `builder` silently drops the shell's log rotation. Add only plugins that `builder` does not list ([builder](../../native/desktop-shell/src/builder.rs)).

### HIGH: installing another tracing subscriber

The telemetry plugin installs the global `tracing` subscriber in its setup. An app that calls `tracing_subscriber::fmt().init()` or another `set_global_default` before it makes the telemetry plugin fail to initialize, and one that installs later gets an error. Emit spans with `tracing` and let the shell record them ([record_telemetry](../../native/desktop-shell/src/record_telemetry/mod.rs)).

### MEDIUM: pointing an exporter at an http URL

Wrong: `new OTLPTraceExporter({ url: "http://localhost:4318/v1/traces" })` in the screen. Nothing listens there in an installed app, and the SDK's own exporter settings accept only http and https URLs while the shell receives telemetry on the `otlp` scheme. Use `startScreenTelemetry`, which passes the exporters as processors with `convertFileSrc("", "otlp")` URLs ([processors](../../src/desktop-telemetry-processors.ts)).

### MEDIUM: Vite on a port Tauri does not load

`devPort` different from the port of `build.devUrl` leaves the development window on a page that never loads. Use the same number in both files ([Vite settings](../../src/desktop-tauri-vite.ts)).

## Completion

- `vp dev` starts on the `devUrl` port, and `tauri dev` opens one window with the screen.
- After a command call, the app's log folder (`app_log_dir()`) has `telemetry/traces.jsonl` with an `ipc.invoke` span whose trace id is the screen's.
- A release build opens the window on `http://127.0.0.1:<port>` and its command calls succeed. A permission error there means the capability passed to `open_window` lacks the permission.

Read [telemetry files and forwarding](references/telemetry.md) when you look for the recorded spans and logs, see telemetry refused or missing, or must change where telemetry is forwarded.

## 出典

- [Shell builder](../../native/desktop-shell/src/builder.rs)
- [Served screen and window](../../native/desktop-shell/src/serve_screen/mod.rs)
- [Telemetry plugin](../../native/desktop-shell/src/record_telemetry/mod.rs)
- [Command tracing](../../native/desktop-shell/src/record_telemetry/invoke.rs)
- [Vite settings](../../src/desktop-tauri-vite.ts)
- [Screen telemetry](../../src/desktop-telemetry-start.ts)
- [Screen instrumentations](../../src/desktop-telemetry-instrumentations.ts)
- [Crate manifest](../../native/desktop-shell/Cargo.toml)
