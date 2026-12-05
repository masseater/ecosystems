# @r_masseater/masseater-utils

The small shared libraries of masseater's repositories in one package. Each library is a subpath, so you import only the one you need and install no more than that library asks for: every dependency a subpath needs besides `effect` is an optional peer dependency.

It requires Node.js 26 or later.

```sh
vp add @r_masseater/masseater-utils
```

| Subpath                                         | What it does                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `@r_masseater/masseater-utils/skerm`            | A horizontally scrolling row of chips for React.                             |
| `@r_masseater/masseater-utils/plugin-kit`       | Shared code for Claude Code plugin hooks and scripts.                        |
| `@r_masseater/masseater-utils/model-server`     | Local models that every Claude Code plugin hook shares, in one process.      |
| `@r_masseater/masseater-utils/node-main`        | Runs an Effect program as a Node.js entry point.                             |
| `@r_masseater/masseater-utils/github-workflow`  | Helpers for GitHub Actions steps written with Effect.                        |
| `@r_masseater/masseater-utils/mapped-import`    | Imports files in your own format from TypeScript.                            |
| `@r_masseater/masseater-utils/kestrion`         | The Node.js package ecosystem as Effect.                                     |
| `@r_masseater/masseater-utils/vitest-otlp`      | A Vitest plugin that receives OTLP telemetry during tests.                   |
| `@r_masseater/masseater-utils/workers-tracing`  | Effect, TanStack Start and Elysia spans in Cloudflare Workers traces.        |
| `@r_masseater/masseater-utils/effect2rs`        | Serde Rust types generated from Effect Schema.                               |
| `@r_masseater/masseater-utils/effect2cs`        | C# types generated from Effect Schema.                                       |
| `@r_masseater/masseater-utils/process`          | Runs commands and reads their output with Effect.                            |
| `@r_masseater/masseater-utils/security-headers` | Security headers for sites, with HTTP, response, static and Vite entries.    |
| `@r_masseater/masseater-utils/lapse`            | A Vite plugin that sends Vitest's spans when an OTLP endpoint is set.        |
| `@r_masseater/masseater-utils/local-server`     | Address and token discovery for apps that talk to a server on the same PC.   |
| `@r_masseater/masseater-utils/browser-test`     | Vite settings for Vitest browser tests that compare screenshots.             |
| `@r_masseater/masseater-utils/ui`               | masseater's shared look: buttons, headings, tables and the theme.            |
| `@r_masseater/masseater-utils/yohaku-protocol`  | Types shared by the Yohaku app and its sync service.                         |
| `@r_masseater/masseater-utils/desktop-shell`    | What Tauri desktop apps share: screen telemetry, Vite settings, media-notes. |

## Install what a subpath needs

Every package a subpath needs is an optional peer dependency, so installing this package adds none of them. Install the ones the subpath you import names in its error when it cannot find them, and nothing else.

## Tauri desktop apps

The release commands run through `tauriReleaseTasks` and `bundleCollect` of `desktop-shell/vite`: `bundle-collect <kind>` copies a Tauri bundle and its signature into `release-assets/`, `updater-feed` writes the updater feed of a released version to the `<name>-updater` GitHub Release, and `updater-key` makes the updater signing key in the `<name>-release` environment and prints the public key. The Rust crates `desktop-shell` and `media-notes` are in `native/`; they ship in this package, so an app depends on them with a path dependency into its `node_modules`.

## Examples

Import an entry and call it. Each snippet is the shortest working use.

```ts
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Console } from "effect";

runMain("my-tool")(Console.log("hello"));
```

```ts
import { ScrollChipRow } from "@r_masseater/masseater-utils/skerm";

import "@r_masseater/masseater-utils/skerm.css";
```

```ts
import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [otlp()] });
```

```ts
import { providers } from "@alchemy.run/cloudflare";
import { withWorkersTracing } from "@r_masseater/masseater-utils/workers-tracing/alchemy";

const traced = withWorkersTracing()(providers());
```

```ts
import { appNamed } from "@r_masseater/masseater-utils/app-name";

export const { prefix: PREFIX, requireAppPrefix } = appNamed("example");
```

The agent skills below describe every subpath in full: its API, the failures it reports and the recipes that go with it.

## Agent skills

The package ships agent skills in `skills/`, one per library. Add `permissions: { "@r_masseater/masseater-utils": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
