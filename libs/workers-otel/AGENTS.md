# @r_masseater/workers-otel

This workspace holds the OpenTelemetry instrumentation of Cloudflare Workers and their tests, and the parts every site on Workers shares, one subpath per library. Every dependency other than `effect` is an optional peer dependency used only by the subpaths that import it.

- `workers-tracing` puts Effect, TanStack Start and Elysia spans into the traces Cloudflare Workers create. Its Effect tracer is the `CloudflareTracer` of Alchemy: do not write a tracer of our own here, and when Alchemy lacks something, add only the difference. Assume only Vite+ and Node.js 26 or later; `workers-tracing` and `app-name` are neutral entries that run in Workers, the browser and Node.js. The `workers-traces` command that reads spans back is the separate `@r_masseater/workers-tracing` package.
- `vitest-otlp` is a Vitest plugin that receives the telemetry code sends during tests. Regenerate the protobuf code with `vp run generate` and do not edit it by hand.
- When you change `workers-tracing`, `vitest-otlp` or their recommendations, also update the measurement use cases and references of the `mstyle` skill in [masseater/agent-plugins](github:masseater/agent-plugins).
- `lapse`: Vitest loads `lapse/sdk` straight through Node, which strips the types, so keep that file free of anything Node cannot run as is. A `test` task sets `cache: { untrackedEnv: ["OTEL_*"] }` through `withOtelEnv`, because Vite Task passes only a fixed list of variables to a cached task.
- `app-name` checks that an Alchemy stack is named after its app and that every named resource starts with the app name. Keep the naming rule here, so every repository checks the same rule.
