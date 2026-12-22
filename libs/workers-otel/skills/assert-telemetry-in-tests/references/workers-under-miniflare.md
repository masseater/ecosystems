# Workers under Miniflare

A Worker running in Miniflare does not read `OTEL_*` variables. Its spans and logs come out of workerd as tail events, and `tailWorker` from `@r_masseater/workers-otel/vitest-otlp/workers` builds a streaming tail Worker that turns them into OTLP and posts them to the receiver. The spans are then the ones Cloudflare records in production: `fetch` for the request (with `url.full`), binding spans such as `kv_put`, and the app's own spans when the Worker is an Effect Worker with `Cloudflare.Telemetry()` or uses `run` from `@r_masseater/workers-otel/workers-tracing/effect`.

```ts
import { waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { tailRuntimeEnv, tailWorker } from "@r_masseater/workers-otel/vitest-otlp/workers";
import { Effect } from "effect";
import { Miniflare } from "miniflare";
import { expect, test } from "vite-plus/test";

const withWorker = (script: string) =>
  Effect.acquireRelease(
    tailWorker({ serviceName: "notes" }).pipe(
      Effect.map(
        (tail) =>
          new Miniflare({
            unsafeRuntimeEnv: tailRuntimeEnv(),
            workers: [
              {
                config: {
                  name: "notes",
                  compatibilityDate: "2026-08-25",
                  manifest: {
                    mainModule: "worker.mjs",
                    modules: { "worker.mjs": { type: "esm", contents: script } },
                  },
                  experimental: { streamingTailConsumers: [{ worker: tail.config.name }] },
                },
              },
              tail,
            ],
          }),
      ),
    ),
    (miniflare) => Effect.promise(() => miniflare.dispose()),
  );

test("a note request is a route span", () =>
  Effect.gen(function* () {
    const miniflare = yield* withWorker(BUNDLED_WORKER);
    yield* Effect.promise(() => miniflare.dispatchFetch("http://localhost/notes/7"));
    const spans = yield* waitForSpans({ where: (span) => span.name === "GET /notes/:id" });

    expect(spans).toHaveLength(1);
  }).pipe(Effect.scoped, Effect.runPromise));
```

- `BUNDLED_WORKER` is the Worker as one ES module. Bundle it with `workerd` first in the export conditions (for example `build` of `vite-plus` with `resolve.conditions: ["workerd", "worker", "browser", "import", "default"]` and `cloudflare:` and `node:` imports external), or the tracing entries of this package resolve to their plain Node versions and the Worker records no app spans.
- `unsafeRuntimeEnv: tailRuntimeEnv()` empties `OTEL_EXPORTER_OTLP_ENDPOINT` for workerd itself; leave it in.
- `tailWorker` needs the receiver, so it fails with `ReceiverNotRunning` outside a test file of a project with `otlp()`, and with `TailWorkerBuildFailed` when the tail Worker cannot be bundled. Its options are `name` (default `vitest-otlp-tail`), `compatibilityDate` and `serviceName`, the `service.name` of everything it forwards (default `worker`).
- The tail Worker exports an invocation when its outcome event arrives, so wait for spans and logs instead of reading them right after `dispatchFetch`.
- `console.log` lines arrive as log records whose `body` is the message; lines written with `Effect.log*` under `run` arrive as structured text that contains the message, so match them with `includes`. Their `spanId` is the span that wrote them.

Source: [src/vitest-otlp-workers.ts](../../../src/vitest-otlp-workers.ts), [src/vitest-otlp-tail-to-otlp.ts](../../../src/vitest-otlp-tail-to-otlp.ts), [src/vitest-otlp-workers.boundary.test.ts](../../../src/vitest-otlp-workers.boundary.test.ts), [src/workers-tracing-workers-tracing.boundary.test.ts](../../../src/workers-tracing-workers-tracing.boundary.test.ts).
