---
name: trace-workers-requests
description: Use when a Cloudflare Worker written with Effect, Elysia or TanStack Start must show its own work in Cloudflare Workers traces and logs, with @r_masseater/workers-otel. Covers running Effect programs so Effect.withSpan and Effect.log land in the request's trace, naming Elysia and TanStack Start requests after their route, turning on traces and logs for every Worker of an Alchemy stack, sampling, and calling Workers AI through the AI Gateway with a traced, retried call. Also use when Workers traces show only the platform's fetch, KV or D1 spans and none of the app's own. Not for checking spans in tests or after a deploy.
---

# trace-workers-requests

Cloudflare already records a span for each request and each binding call (KV, D1, R2, fetch). This skill adds the app's own spans and logs to that same trace. Three pieces do it, and a request is traced only when all that apply are in place:

1. The Alchemy stack turns traces and logs on for every Worker.
2. An Effect Worker of Alchemy provides `Cloudflare.Telemetry()`, and every Effect program that a framework or a plain `fetch` handler runs goes through `run` (or a runner) from `@r_masseater/workers-otel/workers-tracing/effect`.
3. Elysia apps are created with `tracedElysia` from `@r_masseater/workers-otel/workers-tracing/elysia`, and a TanStack Start app registers `requestSpan` and `serverFnSpan`.

Install the package with `effect`, plus the optional peers of the parts you use (`alchemy` and `@alchemy.run/cloudflare`, `elysia`, `@tanstack/react-start`).

## Setup

### Turn on traces and logs in the stack

Wrap the stack's providers with `withWorkersTracing`. It changes every `Worker` the stack deploys:

```ts
import * as Cloudflare from "@alchemy.run/cloudflare";
import { withWorkersTracing } from "@r_masseater/workers-otel/workers-tracing/alchemy";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

export default Alchemy.Stack(
  "notes",
  { providers: withWorkersTracing()(Cloudflare.providers()), state: Cloudflare.state() },
  Effect.gen(function* notes() {
    const website = yield* Cloudflare.Worker("Website", { main: "./src/worker.ts" });
    return { url: website.url };
  }),
);
```

For each Worker this sets `observability.enabled`, persisted logs without invocation logs, persisted traces, and `issues`, and raises `compatibility.date` to at least `COMPATIBILITY_DATE` (exported from the same entry). Settings that the Worker writes itself under `observability.logs` or `observability.traces` win over these defaults. A Worker with `observability: { traces: { enabled: false } }` keeps traces off and only gets `issues`, and a version that has a `parent` is left alone.

Options of `withWorkersTracing(options)`:

| Option            | Effect                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `traceSampleRate` | `headSamplingRate` of traces (default: Cloudflare's, every request).                                                        |
| `logSampleRate`   | `headSamplingRate` of logs.                                                                                                 |
| `tracePersist`    | `false` keeps traces only for export to `destinations`; default `true`.                                                     |
| `destinations`    | Names of OTLP export destinations added to the Worker's own.                                                                |
| `demotedRate`     | `(scriptName) => Effect<Option<number>>`; lowers both rates of an already deployed Worker to that value unless it is lower. |

### Provide `Cloudflare.Telemetry()` in an Effect Worker

A Worker whose handlers are Effects (the third argument of `Cloudflare.Worker`, or `.make()`) needs no runner: Alchemy runs each fetch, RPC call, cron run and Durable Object call, and `Cloudflare.Telemetry()` gives every one of them the Cloudflare tracer. Write the Worker in a `*.worker.ts` file, where msch lets it be the default export and provide its layers, and add `Cloudflare.Telemetry()` to the Worker's single `Effect.provide`:

```ts
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";

export default class Website extends Cloudflare.Worker<Website>()(
  "Website",
  { main: import.meta.url },
  Effect.gen(function* website() {
    return {
      fetch: Effect.logInfo("greeting").pipe(
        Effect.as(HttpServerResponse.text("hello")),
        Effect.withSpan("greeting.make"),
      ),
    };
  }).pipe(Effect.provide(Cloudflare.Telemetry())),
) {}
```

Keep `withWorkersTracing` on the stack's providers as well: it still sets sampling, persistence, Issues and the compatibility date of every Worker, and `Cloudflare.Telemetry()` refuses a compatibility date older than `MIN_CLOUDFLARE_TRACING_DATE`.

### Run every other Effect program through `run`

```ts
import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { Effect } from "effect";

const greet = (name: string) =>
  Effect.logInfo(`greeting ${name}`).pipe(
    Effect.as(new Response(`hello ${name}`)),
    Effect.withSpan("greeting.make", { attributes: { "greeting.name": name } }),
  );

export default {
  fetch: (request: Request): Promise<Response> =>
    run(greet(new URL(request.url).searchParams.get("name") ?? "world")),
};
```

Each `run` provides the Cloudflare tracer of Alchemy (`CloudflareTracer` of `@alchemy.run/cloudflare`), built afresh for that run, and a structured console logger. Every sampled Effect span becomes a Workers span nested under the request's `fetch` span, binding spans such as `kv_put` nest under the Effect span that called them, and log lines belong to the current span. A failed Effect marks its span as an error with `effect.exit: "failure"`, logs `request failed` at Error with the cause, and rejects the promise.

The trace and span ids that Effect reports (`Effect.currentSpan`) are Effect's own, not those of the Workers spans. Wide events and `runWorkersAi` read the Workers trace id instead, so they match `$metadata.traceId` in Workers Observability.

A thrown TanStack Router `redirect(...)` or `notFound()`, or a thrown `Response` below 500, is an answer, not a failure: the span gets `http.response.status_code` and stays unset, and nothing is logged.

`run` resolves to the traced implementation only under the `workerd` export condition, which Cloudflare's tooling (Alchemy, Wrangler, the Cloudflare Vite plugin) uses. Under `node` and `browser` the same import is a plain runner with no tracing, so unit tests in Node need neither `cloudflare:workers` nor any stub.

## Core Patterns

### Give the program services with a runner

When the program needs services, build one runner at module scope and reuse it. `runner(layer)` builds a `ManagedRuntime`, so a call per request rebuilds the layer per request.

```ts
import { runner } from "@r_masseater/workers-otel/workers-tracing/effect";
import { Context, Effect, Layer } from "effect";

class Clock extends Context.Service<Clock, { readonly now: Effect.Effect<number> }>()(
  "notes/Clock",
) {}

const run = runner(Layer.succeed(Clock, { now: Effect.sync(() => Date.now()) }));

export default {
  fetch: (): Promise<Response> =>
    run(
      Clock.pipe(
        Effect.flatMap((clock) => clock.now),
        Effect.map((now) => new Response(`${now}`)),
        Effect.withSpan("clock.read"),
      ),
    ),
};
```

### Name Elysia requests after their route

Create the app with `tracedElysia` instead of `new Elysia`. It takes the same options and returns an Elysia app, so the rest of the code does not change:

```ts
import { run } from "@r_masseater/workers-otel/workers-tracing/effect";
import { tracedElysia } from "@r_masseater/workers-otel/workers-tracing/elysia";
import { Effect } from "effect";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";

const loadNote = (id: string) =>
  Effect.succeed({ id }).pipe(Effect.withSpan("notes.load", { attributes: { "note.id": id } }));

export default tracedElysia({ adapter: CloudflareAdapter })
  .get("/notes/:id", ({ params }) => run(loadNote(params.id)))
  .compile();
```

Each request becomes a span named `GET /notes/:id` with `http.route`, `http.request.method`, `url.path` and `http.response.status_code`. A 5xx answer or a thrown error marks it as an error; an Elysia 404 or another status below 500 does not.

### Trace TanStack Start requests and server functions

Register both middlewares in `src/start.ts`:

```ts
import {
  requestSpan,
  serverFnSpan,
} from "@r_masseater/workers-otel/workers-tracing/tanstack-start";
import { createStart } from "@tanstack/react-start";

export const startInstance = createStart(() => ({
  requestMiddleware: [requestSpan()],
  functionMiddleware: [serverFnSpan()],
}));
```

A request becomes `GET /path` with `tanstack_start.handler`, and a server function becomes `serverFn <name>` with `tanstack_start.server_fn.id`, `tanstack_start.server_fn.name` and `code.file.path`, nested under the request. Run the Effect code inside server functions and loaders with `run` so its spans nest under these.

To serve an Elysia app from a TanStack Start server route, pass its `handle` to `routeHandlers` from the Elysia entry, which answers `GET`, `POST`, `PUT`, `PATCH` and `DELETE`. The Elysia app then renames the Start request span after its own route instead of opening a second one:

```ts
import { routeHandlers, tracedElysia } from "@r_masseater/workers-otel/workers-tracing/elysia";
import { createFileRoute } from "@tanstack/react-router";

const api = tracedElysia({ prefix: "/api" }).get("/notes/:id", ({ params }) => ({ id: params.id }));

export const Route = createFileRoute("/api/$")({
  server: { handlers: routeHandlers(api.handle) },
});
```

## Common Mistakes

### HIGH: running the program with `Effect.runPromise`

```ts
.get("/notes/:id", ({ params }) => Effect.runPromise(loadNote(params.id)))
```

Effect's default tracer keeps spans in memory, so `notes.load` and the logs of the program never reach Workers traces, although the Elysia route span is there. Use `run` or a runner from `@r_masseater/workers-otel/workers-tracing/effect` for every program a request runs, including those inside server functions and loaders. The same holds for a `ManagedRuntime` of your own: run it through `runner(layer)` instead. A Worker that is nothing but `fetch`, `scheduled`, RPC methods or Durable Objects is simpler as an Effect Worker with `Cloudflare.Telemetry()`, where nothing is run by hand.

Source: [src/workers-tracing-effect-tracing.ts](../../src/workers-tracing-effect-tracing.ts), [src/run.ts](../../src/run.ts).

### HIGH: an Effect Worker without `Cloudflare.Telemetry()`

Alchemy runs the handlers with Effect's default tracer, so the Worker records only the platform's spans. Provide `Cloudflare.Telemetry()` in the Worker's `Effect.provide`, next to its binding layers.

Source: `Telemetry` in `@alchemy.run/cloudflare`.

### HIGH: creating the app with `new Elysia`

The app works, but no span is named after the route: the Effect spans hang directly under the platform's `fetch` span, and a thrown error does not mark any request span. Use `tracedElysia` from `@r_masseater/workers-otel/workers-tracing/elysia` in every file that constructs an app.

Source: [src/workers-tracing-elysia.ts](../../src/workers-tracing-elysia.ts).

### HIGH: deploying without `withWorkersTracing`

Without it the Workers keep whatever observability they declare themselves, usually none, so there is no trace to add spans to, and the compatibility date is not raised. Wrap the providers of every stack that deploys a traced Worker. If one Worker sets `observability.traces.enabled: false`, that Worker stays untraced on purpose.

Source: [src/workers-tracing-alchemy.ts](../../src/workers-tracing-alchemy.ts).

### MEDIUM: bundling a Worker without the `workerd` condition

A custom build (for example a test that bundles a Worker for Miniflare) that resolves only `node` or `browser` gets the plain runner, and the Worker silently records no Effect spans. Put `workerd` first in `resolve.conditions`.

Source: the `exports` of [package.json](../../package.json).

### MEDIUM: catching a redirect and failing with an Error

Turning `redirect(...)` or `notFound()` into `Effect.fail(new Error(...))` makes an ordinary answer an error span and a `request failed` log. Let the router's own value propagate; `run` already treats it as an answer.

Source: [src/failure.ts](../../src/failure.ts).

## Completion

The task is done when a deployed request shows, in one trace, the route span (`GET /notes/:id` or `GET /path`), the app's Effect spans nested under it, the binding spans nested under the Effect span that called them, and the app's logs attached to those spans. Check it before deploying with Miniflare and the OTLP receiver of `vitest-otlp`, described in <skill:@r_masseater/workers-otel#assert-telemetry-in-tests>. After a deploy, the `workers-traces` command of the separate `@r_masseater/workers-tracing` package reads the spans back from Cloudflare.

If the Effect spans are missing, look for a program run outside `run`. If the route span is missing, look for an `Elysia` imported from `elysia` or a missing middleware. If nothing of the app shows, look at the stack's providers and the Worker's own `observability`.

## References

- When a Worker calls Workers AI, read [Workers AI calls](references/workers-ai.md) before writing the call.
- When the trace of every request is too much to keep and only failed, slow or marked requests matter, read [wide events](references/wide-events.md).

## 出典

- [src/workers-tracing-alchemy.ts](../../src/workers-tracing-alchemy.ts)
- [src/workers-tracing-effect-tracing.ts](../../src/workers-tracing-effect-tracing.ts)
- [src/workers-tracing-elysia.ts](../../src/workers-tracing-elysia.ts)
- [src/workers-tracing-tanstack-start.ts](../../src/workers-tracing-tanstack-start.ts)
- [src/route-handlers.ts](../../src/route-handlers.ts)
- [src/run.ts](../../src/run.ts)
- [src/failure.ts](../../src/failure.ts)
- [src/span/span.ts](../../src/span/span.ts)
- [src/workers-tracing-workers-tracing.boundary.test.ts](../../src/workers-tracing-workers-tracing.boundary.test.ts)
- [src/workers-tracing-provider.boundary.test.ts](../../src/workers-tracing-provider.boundary.test.ts)
- [src/workers-tracing-demotion.boundary.test.ts](../../src/workers-tracing-demotion.boundary.test.ts)
