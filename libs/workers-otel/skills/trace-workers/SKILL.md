---
name: trace-workers
description: >
  Use when adding application spans to Cloudflare Workers traces with @r_masseater/workers-otel/workers-tracing:
  withWorkersTracing for Alchemy stacks, TanStack Start and Elysia middleware, running Effect
  programs so withSpan and fn become spans, browser spans and logs, runWorkersAi, tail sampling and the
  workers-traces command that checks spans in CI.
---

# trace-workers

Cloudflare Workers traces each request and every binding call by itself.
Those calls include D1, KV, R2, Durable Objects and `fetch`.
This package nests the application's own steps above those spans in the same trace.
The steps are the route, the server function and each `Effect.withSpan` or `Effect.fn`.
Traces are kept only on the Workers Paid plan.

## Entries

| Entry               | Use                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `./alchemy`         | `withWorkersTracing` turns on logs, traces and Workers Issues for every Worker of a stack                                  |
| `./tanstack-start`  | `requestSpan` and `serverFnSpan` middleware                                                                                |
| `./elysia`          | Drop-in `Elysia` whose requests and routes become spans, and `routeHandlers` for mounting it in a file route               |
| `./effect`          | `run`, `runner`, `layer`, and `withTailSampling`, which send Effect spans and logs into the Workers trace                  |
| `./browser-spans`   | `browserSpans({ service })`, a handler that accepts OTLP JSON spans from the browser                                       |
| `./browser-logs`    | `browserLogs({ service })`, a handler that accepts OTLP JSON logs from the browser, such as Web Vitals and clicks          |
| `./browser-metrics` | `browserMetrics({ service })`, a handler that accepts OTLP JSON metrics from the browser, such as Effect `Metric` counters |
| `./workers-ai`      | `runWorkersAi`, which retries out-of-capacity errors and records `gen_ai.*` attributes                                     |

On Node.js and in the browser, `./effect`, `./tanstack-start` and `./elysia` resolve to pass-through versions.
The same imports therefore work in tests and client bundles.

## Setup

```ts no-check
import { providers, state } from "@alchemy.run/cloudflare";
import { withWorkersTracing } from "@r_masseater/workers-otel/workers-tracing/alchemy";
import { Stack } from "alchemy";

export default Stack(
  "my-app",
  { providers: withWorkersTracing()(providers()), state: state() },
  app,
);
```

TanStack Start sets the middleware in `src/start.ts`.

```ts no-check
import {
  requestSpan,
  serverFnSpan,
} from "@r_masseater/workers-otel/workers-tracing/tanstack-start";
import { createStart } from "@tanstack/react-start";

export const startInstance = createStart(() => ({
  requestMiddleware: [requestSpan],
  functionMiddleware: [serverFnSpan],
}));
```

Elysia: import `Elysia` from `@r_masseater/workers-otel/workers-tracing/elysia` instead of `elysia`.

## Running Effect programs

Every Effect that should appear in the trace runs through `run` or a `runner`. Running it with `Effect.runPromise` loses the Workers tracer, so its spans never reach the trace.

```ts no-check
import { run, runner } from "@r_masseater/workers-otel/workers-tracing/effect";

await run(loadInvite(id));

const runWithDb = runner(DatabaseLive);
await runWithDb(saveItem(item));
```

Use `layer` when another runtime must own the program, for example `ManagedRuntime.make(Layer.merge(layer, AppLive))`.

## Browser telemetry

Point the OpenTelemetry Browser SDK's OTLP JSON exporters at the app's own Worker and answer them with these handlers.

```ts no-check
import { browserLogs } from "@r_masseater/workers-otel/workers-tracing/browser-logs";
import { browserMetrics } from "@r_masseater/workers-otel/workers-tracing/browser-metrics";
import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";

const spans = browserSpans({ service: "my-app" });
const logs = browserLogs({ service: "my-app" });
const metrics = browserMetrics({ service: "my-app" });
```

Each handler takes a `Request` and returns a `Response`.
It accepts only same-origin `POST` requests of at most 64 KiB and 256 items.
It keeps only the items whose `service.name` is `service`, and writes each one to Workers Logs as `otlp.span` or `otlp.log` with its trace ID, span ID and attributes, or as `otlp.metric` with one line for each data point that changed, its metric name, kind, value or count, sum, minimum and maximum, and attributes.
Do not trace these routes, or every export creates more telemetry.

## Workers AI

```ts no-check
import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";

const answer =
  yield *
  runWorkersAi({
    operation: "chat",
    model: "@cf/cloudflare/clef-flash",
    call: (options) => env.AI.run("@cf/cloudflare/clef-flash", { messages }, options),
  });
```

It fails with `WorkersAiError` and logs a cut-off answer. The msch preset reports a Workers AI call made outside `runWorkersAi` with its `workers-ai-through-runner` rule.

## Checking spans in CI

Cloudflare Workers writes traces directly to the native `otel` dataset, which `workers-traces` reads back through the Workers Observability API.
Pass `traceSampleRate`, `logSampleRate`, and `tracePersist` to `withWorkersTracing` to control sampling and persistence for every Worker in the stack that sets no `headSamplingRate` or `persist` of its own.
Pass `demotedRate`, a function from a script name to an optional rate, when another process lowers a Worker's sampling after deploy: a deploy then keeps the lower of that rate and the Worker's own `headSamplingRate`.
A request that `workers-traces --expect` checks can include the `x-trace-verify` verification header when paired with `withTailSampling`.

## Errors in logs and the wide event

The console logger of `./effect` adds `exception.type`, `exception.message` and `exception.stacktrace`, the stacks of nested causes included, to every Warn or higher log that carries a non-empty cause, so Workers Issues groups it by its stack.
`withTailSampling` keeps the same fields on each Error log of the wide event. A failure that no Error log recorded adds one `request failed` Error log, and an Error log whose failed values an earlier log already carried gets `exception.repeated: true` instead of a second stack.
When the response body is a stream, the wide event is written when the stream ends or the client cuts it: `durationMs` is the time to the response and `streamMs` the time the stream lasted, which never makes the event slow on its own.
The wide event holds about 200 KB: Error and Fatal logs are always kept, and the logs and spans past the limit are counted in `droppedLogs` and `droppedSpans`.
`browserLogs` writes every browser log at Info, keeping its severity as `severityNumber` and `severityText`, so browser errors never count as Worker errors.

```sh
workers-traces --request https://app.example.com/ --expect "GET /" --expect invite.load --wait 60
```

| Flag        | Default                 | Meaning                                               |
| ----------- | ----------------------- | ----------------------------------------------------- |
| `--account` | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID                                 |
| `--service` | all                     | Show only this Worker's spans                         |
| `--minutes` | `15`                    | How far back to look                                  |
| `--limit`   | `500`                   | Most spans to read                                    |
| `--request` | none                    | Send a GET first and look only at the trace it starts |
| `--expect`  | none                    | Span name that must be present; repeatable            |
| `--wait`    | `0`                     | Seconds to retry until every expected span arrives    |

The `workers-traces` command comes from the separate `@r_masseater/workers-tracing` package, because a command needs its Cloudflare client installed. Add it with `vp add -D @r_masseater/workers-tracing`. The CLI needs a Cloudflare API token that can read Workers Observability.

## Common mistakes

- Calling `Effect.runPromise` in a Worker. The spans exist but are not attached to the request's trace.
- Adding a tracer layer from `@effect/opentelemetry` as well. Workers already exports the trace, and a second exporter duplicates spans.
- Expecting spans on the Workers Free plan. Traces are not kept there.

This skill describes [`src`](../../src), [`src/tail-sampling`](../../src/tail-sampling/index.ts), [`src/receive-browser`](../../src/receive-browser/index.ts), [`src/log`](../../src/log/index.ts), [`src/span`](../../src/span/index.ts), [`src/exception`](../../src/exception/index.ts) and [`README.md`](../../README.md).
