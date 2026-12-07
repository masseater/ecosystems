---
name: trace-workers
description: >
  Use when adding application spans to Cloudflare Workers traces with @r_masseater/workers-otel/workers-tracing:
  withWorkersTracing for Alchemy stacks, TanStack Start and Elysia middleware, running Effect
  programs so withSpan and fn become spans, browser spans and logs, runWorkersAi, traceSink and the
  workers-traces command that checks spans in CI.
---

# trace-workers

Cloudflare Workers traces each request and every binding call by itself.
Those calls include D1, KV, R2, Durable Objects and `fetch`.
This package nests the application's own steps above those spans in the same trace.
The steps are the route, the server function and each `Effect.withSpan` or `Effect.fn`.
Traces are kept only on the Workers Paid plan.

## Entries

| Entry               | Use                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `./alchemy`         | `withWorkersTracing` turns on logs, traces and Workers Issues for every Worker of a stack. `traceSink` deploys the sink the CLI reads |
| `./tanstack-start`  | `requestSpan` and `serverFnSpan` middleware                                                                                           |
| `./elysia`          | Drop-in `Elysia` whose requests and routes become spans, and `routeHandlers` for mounting it in a file route                          |
| `./effect`          | `run`, `runner` and `layer`, which send Effect spans and logs into the Workers trace                                                  |
| `./browser-spans`   | `browserSpans({ service })`, a handler that accepts OTLP JSON spans from the browser                                                  |
| `./browser-logs`    | `browserLogs({ service })`, a handler that accepts OTLP JSON logs from the browser, such as Web Vitals and clicks                     |
| `./browser-metrics` | `browserMetrics({ service })`, a handler that accepts OTLP JSON metrics from the browser, such as Effect `Metric` counters            |
| `./workers-ai`      | `runWorkersAi`, which retries out-of-capacity errors and records `gen_ai.*` attributes                                                |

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

Deploy `traceSink()` once per account as its own stack.
Then name its destination in `withWorkersTracing({ destinations: ["workers-tracing"] })`.
The sink logs every received span, and `workers-traces` reads them back through the Workers Observability API.
Every span becomes one Workers Logs event, so a busy Worker can exceed the monthly allowance of log events.
Pass `traceSampleRate` and `logSampleRate`, from 0 to 1, to `withWorkersTracing` to keep that share of the traces and invocation logs of every Worker in the stack that sets no `headSamplingRate` of its own.
A request that `workers-traces --expect` checks is kept only at the sampled share, so a Worker that CI checks this way keeps its own `headSamplingRate: 1`.

```sh
workers-traces --request https://app.example.com/ --expect "GET /" --expect invite.load --wait 60
```

| Flag        | Default                                            | Meaning                                               |
| ----------- | -------------------------------------------------- | ----------------------------------------------------- |
| `--account` | `CLOUDFLARE_ACCOUNT_ID`                            | Cloudflare account ID                                 |
| `--sink`    | `WORKERS_TRACES_SINK`, else `workers-tracing-sink` | The traceSink Worker name                             |
| `--service` | all                                                | Show only this Worker's spans                         |
| `--minutes` | `15`                                               | How far back to look                                  |
| `--limit`   | `500`                                              | Most spans to read                                    |
| `--request` | none                                               | Send a GET first and look only at the trace it starts |
| `--expect`  | none                                               | Span name that must be present; repeatable            |
| `--wait`    | `0`                                                | Seconds to retry until every expected span arrives    |

The `workers-traces` command comes from the separate `@r_masseater/workers-tracing` package, because a command needs its Cloudflare client installed. Add it with `vp add -D @r_masseater/workers-tracing`. The CLI needs a Cloudflare API token that can read Workers Observability.

## Common mistakes

- Calling `Effect.runPromise` in a Worker. The spans exist but are not attached to the request's trace.
- Adding a tracer layer from `@effect/opentelemetry` as well. Workers already exports the trace, and a second exporter duplicates spans.
- Expecting spans on the Workers Free plan. Traces are not kept there.

This skill describes [`src`](../../src), [`src/sink-traces`](../../src/sink-traces/index.ts), [`src/receive-browser`](../../src/receive-browser/index.ts), [`src/log`](../../src/log/index.ts), [`src/span`](../../src/span/index.ts) and [`README.md`](../../README.md).
