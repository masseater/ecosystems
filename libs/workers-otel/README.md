# @r_masseater/workers-otel

OpenTelemetry for Cloudflare Workers and their tests, and the parts that sites on Workers share. Each library is a subpath, and every package a subpath needs besides `effect` is an optional peer dependency.

```sh
vp add @r_masseater/workers-otel effect
```

| Subpath                                       | What it does                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `@r_masseater/workers-otel/workers-tracing/*` | Effect, TanStack Start and Elysia spans in Cloudflare Workers traces.     |
| `@r_masseater/workers-otel/vitest-otlp`       | A Vitest plugin that receives OTLP telemetry during tests.                |
| `@r_masseater/workers-otel/lapse`             | A Vite plugin that sends Vitest's spans when an OTLP endpoint is set.     |
| `@r_masseater/workers-otel/security-headers`  | Security headers for sites, with HTTP, response, static and Vite entries. |
| `@r_masseater/workers-otel/app-name`          | Checks that an Alchemy stack and its resources carry the app name.        |

```ts
import { providers } from "@alchemy.run/cloudflare";
import { withWorkersTracing } from "@r_masseater/workers-otel/workers-tracing/alchemy";

const traced = withWorkersTracing()(providers());
```

```ts
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [otlp()] });
```

## Core Concepts

- **Subpath**: each library is imported on its own, and only its optional peers need installing.
- **Span**: one recorded piece of work, seen in Cloudflare Workers traces or received during tests.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/workers-otel": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
