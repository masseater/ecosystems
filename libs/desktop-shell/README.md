# @r_masseater/desktop-shell

What masseater's Tauri desktop apps share, from npm and from this repository's Rust crates.

It requires Node.js 26 or later.

```sh
vp add -D @r_masseater/desktop-shell
```

| Entry                                             | What it does                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `@r_masseater/desktop-shell/telemetry`            | Starts the OpenTelemetry Browser SDK in a Tauri screen and sends to the shell's telemetry files.     |
| `@r_masseater/desktop-shell/vite`                 | Vite settings and Vite Task tasks for a Tauri app: cargo checks, screenshot tests and release tasks. |
| `@r_masseater/desktop-shell/media-notes`          | React parts for apps that mark and comment on ranges of media.                                       |
| `@r_masseater/desktop-shell/media-notes/protocol` | The Effect Schema types those apps exchange with the Rust side.                                      |
| `bundle-collect <kind>`                           | Copies a Tauri bundle and its signature into `release-assets/`.                                      |
| `updater-feed`                                    | Writes the updater feed of a released version to the `<name>-updater` GitHub Release.                |
| `updater-key`                                     | Makes the updater signing key in the `<name>-release` environment and prints the public key.         |

Install the peer dependencies of the entry you import: `@tauri-apps/api` and the `@opentelemetry/*` browser packages for `telemetry`, `vite-plus`, `@tailwindcss/vite` and `@vitejs/plugin-react` for `vite`, and `react`, `@effect/atom-react`, `@tauri-apps/api`, `lucide-react` and `niconico-embed-player` for `media-notes`.

The Rust crates `desktop-shell` and `media-notes` are in `native/`. Depend on them with a git dependency on this repository pinned to a commit.

```ts
import { startScreenTelemetry } from "@r_masseater/desktop-shell/telemetry";

startScreenTelemetry("my-app-screen");
```

## Agent skills

The package ships the `build-tauri-app` skill in `skills/`. Add `permissions: { "@r_masseater/desktop-shell": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links it into the skill directories of your agents.
