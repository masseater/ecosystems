# @r_masseater/masseater-utils

This workspace holds the small shared libraries that masseater's repositories use, as subpaths of one npm package. A library gets a subpath here instead of its own package, so a new helper never needs a new npm name.

- Add a library as `src/app/<name>.ts` plus the slices it needs. Name every file in `src/app` after its library: `<name>.ts` is the entry, `<name>-<part>.ts` is another entry or a test of it.
- Install nothing for a subpath that the subpath does not import. Every dependency other than `effect` is an optional peer dependency, and `effect` is one too, because `plugin-kit` bundles what it needs of Effect so a Claude Code plugin installs this package alone.
- Do not add a `bin` here. A command needs its dependencies installed, and a required peer or dependency would reach every plugin that installs `plugin-kit`. A command goes in its own package.
- Keep Node.js 26 or later as the only runtime assumption, except `skerm` (a browser entry) and `workers-tracing` and `app-name` (neutral entries that run in Workers, the browser and Node.js).

The rules of each library follow.

- `skerm`: the scrolling chip row that more than one site uses. Keep the fade and the arrow buttons in CSS (scroll-driven animations); the component only reveals the current chip and pages the row. Do not read a theme: the stylesheet reads its own custom properties (`--skerm-*`) and falls back to system colors, so a site sets them on any ancestor. Add a feature when a site needs it, not an option that no site uses.
- `plugin-kit`: the code that more than one Claude Code plugin in [masseater/skills](github:masseater/skills) needs. The plugins depend on it from npm. Write it with Effect and bundle Effect into `dist`. Put code here when a second plugin needs it.
- `node-main`: runs an Effect program as a Node.js entry point with the Node services, an HTTP client and OTLP tracing provided.
- `github-workflow`: helpers for GitHub Actions steps written with Effect.
- `mapped-import`: imports files in the owner's own formats from TypeScript.
- `kestrion`: ports the Node.js package ecosystem to Effect. Never parse a file here: call the reader the file's own tool ships, and turn its result into Effect values. Keep one entry per upstream (`./npm`, `./pnpm`, `./node`), each upstream package an optional peer dependency used only by its entry. Do not expose an upstream package's types in a public signature. Do not add a field, reader or helper that nothing uses yet. Do not put the policy of one tool here.
- `vitest-otlp`: a Vitest plugin that receives the telemetry code sends during tests. Regenerate the protobuf code with `vp run generate` and do not edit it by hand. When you change it or its recommendations, also update the `measure-everything` skill in [masseater/skills](github:masseater/skills).
- `workers-tracing`: puts Effect, TanStack Start and Elysia spans into the traces Cloudflare Workers create. Assume only Vite+ and Node.js 26 or later. When you change it or its recommendations, also update the `measure-everything` skill in [masseater/skills](github:masseater/skills). The `workers-traces` command that reads spans back lives in the separate `@r_masseater/workers-tracing` package in [masseater/masseater.dev](github:masseater/masseater.dev).
- `usage-meter`: counts which rules and functions a library's callers really call, so that an export nobody calls can be found. A library wraps its rule records or functions with `usageMeter(import.meta.url)` where it exports them, and lint engines wrap the plugins they load. Without `USAGE_METER_SPOOL` the meter returns every value unchanged, so it adds nothing per call; with it, each process counts in memory and writes one file to the spool when it exits (on `beforeExit`, and at the end of `node-main`). `usage-meter/report` merges the spool and builds the OTLP/HTTP JSON that `msch usage` sends. Never send from the measured process itself.
- `app-name`: checks that an Alchemy stack is named after its app and that every named resource starts with the app name. Keep the naming rule here, so every repository checks the same rule.
