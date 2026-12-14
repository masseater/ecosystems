---
name: trace-vitest-runs
description: Use when Vitest's own spans (test files, imports and each test with its duration) must reach an OpenTelemetry backend whenever an OTLP endpoint is configured, for example to see slow tests of CI runs in Honeycomb, Grafana or Jaeger, with the lapse Vite plugin of @r_masseater/workers-otel. Covers adding lapse() to vite.config.ts, letting a cached Vite Task test task see the OTEL_* variables with withOtelEnv, and the variables that turn it on. Not for asserting on the telemetry of the code under test.
---

# trace-vitest-runs

`lapse()` turns on Vitest's experimental OpenTelemetry support when `OTEL_EXPORTER_OTLP_ENDPOINT` is set while the config loads, with a Node SDK whose service name is `vitest` and whose traces go over OTLP/HTTP. Without the variable it adds nothing, so local runs stay as they are.

## Setup

```sh
vp add -D @r_masseater/workers-otel effect @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http
```

Add the plugin, and wrap the whole config with `withOtelEnv` after the `test` task is declared:

```ts
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default withOtelEnv(
  defineConfig({
    plugins: [lapse()],
    run: { tasks: { test: { command: "vp test run", cache: { input: ["src/**"] } } } },
  }),
);
```

`withOtelEnv` adds `untrackedEnv: OTEL_ENV` (`["OTEL_*"]`) to `run.tasks.test.cache` and keeps the rest of the task. Vite Task passes only a fixed list of variables to a cached task, so without it `vp run test` never sees `OTEL_EXPORTER_OTLP_ENDPOINT`, and the variables still do not change the cache key.

## Core Patterns

### Turn it on in CI

Set the standard exporter variables in the job that runs the tests:

```yaml
env:
  OTEL_EXPORTER_OTLP_ENDPOINT: https://otlp.example.com
  OTEL_EXPORTER_OTLP_HEADERS: authorization=Bearer ${{ secrets.OTLP_TOKEN }}
```

The SDK reads every other `OTEL_*` variable as usual, such as `OTEL_RESOURCE_ATTRIBUTES` for the branch or the commit.

### Cover every workspace

In a monorepo, apply both in every `vite.config.ts` that declares a `test` task; each one is a separate cached task with its own environment.

## Common Mistakes

### HIGH: `lapse()` without `withOtelEnv`

`vp test run` sends spans, but `vp run test` (and every hook or CI step that runs the cached task) starts Vitest without `OTEL_EXPORTER_OTLP_ENDPOINT`, so nothing is sent and nothing fails. Wrap the config with `withOtelEnv`.

Source: [src/lapse-config.ts](../../src/lapse-config.ts), [AGENTS.md](../../AGENTS.md).

### MEDIUM: wrapping a config that has no `test` task

`withOtelEnv` creates `run.tasks.test` when it is missing, holding only `cache` and no `command`. Declare the `test` task with its command inside the wrapped config, or leave `withOtelEnv` out of a config that runs no `test` task.

Source: [src/lapse-config.ts](../../src/lapse-config.ts).

### MEDIUM: setting the endpoint after the config loaded

`lapse()` reads `OTEL_EXPORTER_OTLP_ENDPOINT` once, when Vite loads the config. A variable set from inside a test file or a setup file comes too late. Set it in the environment of the command.

Source: [src/lapse.ts](../../src/lapse.ts).

## Completion

Run the tests with `OTEL_EXPORTER_OTLP_ENDPOINT` pointing at the backend (or at a local collector) through the same command CI uses, such as `vp run test`, and find spans of service `vitest` there. Then run it without the variable and confirm the run behaves as before.

## 出典

- [src/lapse.ts](../../src/lapse.ts)
- [src/lapse-config.ts](../../src/lapse-config.ts)
- [src/lapse-sdk.ts](../../src/lapse-sdk.ts)
- [src/lapse.test.ts](../../src/lapse.test.ts)
- [AGENTS.md](../../AGENTS.md)
