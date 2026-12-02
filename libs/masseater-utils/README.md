# @r_masseater/masseater-utils

The small shared libraries of masseater's repositories in one package. Each library is a subpath, so you import only the one you need and install no more than that library asks for: every dependency a subpath needs besides `effect` is an optional peer dependency.

It requires Node.js 26 or later.

```sh
vp add @r_masseater/masseater-utils
```

| Subpath                                         | What it does                                                               |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| `@r_masseater/masseater-utils/skerm`            | A horizontally scrolling row of chips for React.                           |
| `@r_masseater/masseater-utils/plugin-kit`       | Shared code for Claude Code plugin hooks and scripts.                      |
| `@r_masseater/masseater-utils/model-server`     | Local models that every Claude Code plugin hook shares, in one process.    |
| `@r_masseater/masseater-utils/node-main`        | Runs an Effect program as a Node.js entry point.                           |
| `@r_masseater/masseater-utils/github-workflow`  | Helpers for GitHub Actions steps written with Effect.                      |
| `@r_masseater/masseater-utils/mapped-import`    | Imports files in your own format from TypeScript.                          |
| `@r_masseater/masseater-utils/kestrion`         | The Node.js package ecosystem as Effect.                                   |
| `@r_masseater/masseater-utils/vitest-otlp`      | A Vitest plugin that receives OTLP telemetry during tests.                 |
| `@r_masseater/masseater-utils/workers-tracing`  | Effect, TanStack Start and Elysia spans in Cloudflare Workers traces.      |
| `@r_masseater/masseater-utils/effect2rs`        | Serde Rust types generated from Effect Schema.                             |
| `@r_masseater/masseater-utils/effect2cs`        | C# types generated from Effect Schema.                                     |
| `@r_masseater/masseater-utils/process`          | Runs commands and reads their output with Effect.                          |
| `@r_masseater/masseater-utils/security-headers` | Security headers for sites, with HTTP, response, static and Vite entries.  |
| `@r_masseater/masseater-utils/lapse`            | A Vite plugin that sends Vitest's spans when an OTLP endpoint is set.      |
| `@r_masseater/masseater-utils/local-server`     | Address and token discovery for apps that talk to a server on the same PC. |
| `@r_masseater/masseater-utils/browser-test`     | Vite settings for Vitest browser tests that compare screenshots.           |
| `@r_masseater/masseater-utils/ui`               | masseater's shared look: buttons, headings, tables and the theme.          |
| `@r_masseater/masseater-utils/yohaku-protocol`  | Types shared by the Yohaku app and its sync service.                       |

## Install what a subpath needs

Install the peer dependencies of the subpath you import, and nothing else. A subpath that needs no extra package, such as `plugin-kit` (which bundles what it needs of Effect), installs this package alone.

| Subpath            | Install besides this package                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `skerm`            | `react`                                                                                                                                           |
| `plugin-kit`       | Nothing.                                                                                                                                          |
| `model-server`     | Nothing. The server installs its inference runtime into the user's cache folder with `npm` on the first call.                                     |
| `node-main`        | `effect` and `@effect/platform-node`                                                                                                              |
| `github-workflow`  | `effect`                                                                                                                                          |
| `mapped-import`    | `effect` and `ts-content-mapper`, plus `vite-plus` for `mapped-import/vite`                                                                       |
| `kestrion`         | `effect`, plus the readers of the entry you use: `@npmcli/package-json` for `kestrion/npm`, the `@pnpm/*` readers for `kestrion/pnpm`             |
| `vitest-otlp`      | `effect`, `@bufbuild/protobuf` and `vite-plus`                                                                                                    |
| `workers-tracing`  | `effect`, plus `@tanstack/react-start`, `elysia`, `alchemy` or `@alchemy.run/cloudflare` for the entry that wraps them                            |
| `effect2rs`        | `effect`                                                                                                                                          |
| `effect2cs`        | `effect` and `quicktype-core`                                                                                                                     |
| `process`          | `effect`                                                                                                                                          |
| `security-headers` | `effect`, plus `vite-plus` for `security-headers/vite`                                                                                            |
| `lapse`            | `effect`, `vite-plus`, `@opentelemetry/sdk-node` and `@opentelemetry/exporter-trace-otlp-http`                                                    |
| `local-server`     | `effect`, plus `@effect/platform-node`, `@effect/sql-sqlite-node` and `srvx` for `local-server/node` and `local-server/serve`                     |
| `browser-test`     | `vite-plus`, `@vitest/browser-playwright`, `playwright` and `dejavu-fonts-ttf`                                                                    |
| `ui`               | `react`, `tailwindcss`, `tw-animate-css`, `@fontsource-variable/roboto-flex`, `class-variance-authority`, `clsx`, `tailwind-merge` and `radix-ui` |
| `yohaku-protocol`  | `effect`                                                                                                                                          |

The `peerDependencies` of `package.json` are the exact list with ranges.

## Examples

Import an entry and call it. Each snippet is the shortest working use.

```ts
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Console } from "effect";

runMain("my-tool")(Console.log("hello"));
```

```ts
import { isRecord, parseJson } from "@r_masseater/masseater-utils/plugin-kit";

const parsed = parseJson(text);
if (parsed._tag === "Some" && isRecord(parsed.value)) {
  console.log(parsed.value["tool_name"]);
}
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

| Skill                       | Library           |
| --------------------------- | ----------------- |
| `add-scroll-chip-row`       | `skerm`           |
| `read-hook-input`           | `plugin-kit`      |
| `find-cache-folder`         | `plugin-kit`      |
| `use-model-server`          | `model-server`    |
| `run-effect-main`           | `node-main`       |
| `write-actions-steps`       | `github-workflow` |
| `import-custom-format`      | `mapped-import`   |
| `read-node-ecosystem`       | `kestrion`        |
| `assert-exported-telemetry` | `vitest-otlp`     |
| `trace-workers`             | `workers-tracing` |
| `name-stack-resources`      | `app-name`        |

## License

[MIT](LICENSE)
