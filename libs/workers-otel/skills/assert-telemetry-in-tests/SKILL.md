---
name: assert-telemetry-in-tests
description: Use when a Vitest test must prove which OpenTelemetry spans, logs or metrics code really exports, with the vitest-otlp plugin of @r_masseater/workers-otel. Covers adding the otlp() plugin, exporting from the OpenTelemetry Node SDK, Effect's Otlp layers or a child process without configuring an endpoint, waiting for telemetry with waitForSpans, waitForLogs and waitForMetrics, clearing it between tests, checking a Cloudflare Worker's spans under Miniflare through a tail worker, checking attribute names against the OpenTelemetry semantic conventions with Weaver, and reading files an OpenTelemetry Collector wrote. Not for adding spans to the code under test.
---

# assert-telemetry-in-tests

The `otlp()` plugin starts an OTLP receiver (HTTP and gRPC on free local ports) for the test run and points the standard `OTEL_*` variables at it. Anything that configures its exporter from the environment, in the test process or in a child process, then sends to the receiver, and the test waits for what it expects.

## Setup

```sh
vp add -D @r_masseater/workers-otel effect
```

Add the plugin to the Vitest config, or to the project whose tests read telemetry when the config has `test.projects`:

```ts
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [otlp()] });
```

Each test file then sees `OTEL_EXPORTER_OTLP_ENDPOINT` set to the receiver (its gRPC address when `OTEL_EXPORTER_OTLP_PROTOCOL` is `grpc`), `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER` and `OTEL_LOGS_EXPORTER` set to `otlp`, the per-signal endpoint variables emptied, and short export delays (`OTEL_BSP_SCHEDULE_DELAY` and `OTEL_BLRP_SCHEDULE_DELAY` 50 ms, `OTEL_METRIC_EXPORT_INTERVAL` 100 ms) unless they are already set. The receiver drops what it holds when a test file starts.

## Core Patterns

### Wait for the span the code must export

```ts
import { waitForLogs, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import { expect, test } from "vite-plus/test";

import { placeOrder } from "./orders.ts";

const telemetry = Otlp.layerFromConfig({ resource: { serviceName: "checkout" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
);

test("placing an order exports its span and a log inside it", () =>
  Effect.gen(function* () {
    const runtime = ManagedRuntime.make(telemetry);
    yield* runtime.contextEffect.pipe(
      Effect.flatMap((context) => placeOrder("o-7").pipe(Effect.provideContext(context))),
    );
    yield* runtime.disposeEffect;

    const [span] = yield* waitForSpans({
      where: (span) => span.name === "place order" && span.attributes["order.id"] === "o-7",
    });
    const logs = yield* waitForLogs({ where: (log) => log.body === "order placed" });

    expect(span?.resource["service.name"]).toBe("checkout");
    expect(logs[0]?.traceId).toBe(span?.traceId);
  }).pipe(Effect.runPromise));
```

`waitForSpans`, `waitForLogs` and `waitForMetrics` poll the receiver every 20 ms for up to 5 seconds until `count` items (default 1) match `where`, and return every match. Pass `timeout` or `interval` as a `Duration` to change that. When too few arrive they fail with `TelemetryNotReceived`, whose message says how many matched out of how many arrived. Put every property the test cares about into `where`, so a missing attribute fails the wait instead of passing it.

Disposing the runtime (or calling `shutdown()` on a `NodeSDK`) flushes what the exporter still holds; without it the test waits for the next batch.

The items are plain objects: `ReceivedSpan` has `traceId`, `spanId`, `parentSpanId`, `name`, `kind`, `attributes`, `events`, `links`, `status` (`{ code: "STATUS_CODE_ERROR", message }` for an error, `{}` when unset), `resource` and `scope`; ids are hex strings and `attributes` and `resource` are flat records. `ReceivedLogRecord` has `body`, `severityText`, `attributes`, `traceId` and `spanId`; `ReceivedMetric` has `name`, `type` (such as `sum`) and `dataPoints`.

### Export from the OpenTelemetry Node SDK or a child process

`new NodeSDK({ serviceName })` with no exporter options sends all three signals to the receiver. Call `await sdk.shutdown()` before waiting, and in a test file that starts more than one SDK, also call `disable()` on `trace`, `metrics`, `logs`, `propagation` and `context` of `@opentelemetry/api` so the next SDK can register.

A child process started with the test's environment (for example `extendEnv: true` of `ChildProcess.make` in `effect/process`) inherits the receiver. Tell the runs apart by `OTEL_SERVICE_NAME` and filter on `span.resource["service.name"]`. gzip-compressed exports and OTLP/gRPC are read too; for gRPC set `OTEL_EXPORTER_OTLP_PROTOCOL=grpc` and `OTEL_EXPORTER_OTLP_ENDPOINT` to `grpcEndpoint` of `yield* receiverAddress`.

### Isolate the tests of one file

Everything sent during a test file stays in the receiver until the next file starts. Filter with `where`, or yield `clearTelemetry` at the start of a test. `receivedSpans`, `receivedLogs` and `receivedMetrics` return what has arrived so far without waiting; use them only after a wait, for example to assert that nothing else arrived.

### Read files an OpenTelemetry Collector wrote

`spansInFile`, `logsInFile` and `metricsInFile` from `@r_masseater/workers-otel/vitest-otlp/collector-files` take the text of a Collector `file` exporter (one OTLP JSON object per line) and return the same item shapes, as an Effect that fails with a `SchemaError` on a line that is not OTLP JSON.

## Common Mistakes

### HIGH: reading what arrived instead of waiting for the expected item

```ts
test("placing an order exports its span", () =>
  Effect.gen(function* () {
    const [first] = yield* receivedSpans;
    expect(first?.attributes["order.id"]).toBe("o-7");
  }).pipe(Effect.runPromise));
```

Exports arrive asynchronously, and the receiver also holds what earlier tests of the file and other code sent, so the first span is often not the one under test. Wait with `waitForSpans({ where })` and match on name and attributes.

Source: [src/vitest-otlp.ts](../../src/vitest-otlp.ts), [src/vitest-otlp-setup.ts](../../src/vitest-otlp-setup.ts).

### HIGH: a hard-coded exporter URL or a missing plugin

An exporter given its own `url` sends past the receiver, and the wait times out with `received 0 matching of 0`. Leave the endpoint to the environment. When the plugin is not in the config of the project that runs the test, every read fails with `ReceiverNotRunning`.

Source: [src/receive-otlp/environment.ts](../../src/receive-otlp/environment.ts), [src/vitest-otlp-current-receiver.ts](../../src/vitest-otlp-current-receiver.ts).

### MEDIUM: asserting before the exporter flushed

Without `runtime.disposeEffect` or `sdk.shutdown()`, metrics in particular arrive only at the next export interval. The wait usually covers it, but a short `timeout` turns it into a failure.

Source: [src/vitest-otlp-node-sdk.boundary.test.ts](../../src/vitest-otlp-node-sdk.boundary.test.ts), [src/vitest-otlp-effect.boundary.test.ts](../../src/vitest-otlp-effect.boundary.test.ts).

## Completion

The test is right when it passes against the instrumented code and fails when the span, the attribute or the log it checks is removed. Try that once by deleting the attribute in the code under test: the wait must fail with `TelemetryNotReceived`.

## References

- When the code under test is a Cloudflare Worker, read [Workers under Miniflare](references/workers-under-miniflare.md) to receive its spans and logs through a tail worker.
- When attribute and span names must follow the OpenTelemetry semantic conventions, read [semantic conventions](references/semantic-conventions.md).

## 出典

- [src/vitest-otlp.ts](../../src/vitest-otlp.ts)
- [src/vitest-otlp-setup.ts](../../src/vitest-otlp-setup.ts)
- [src/vitest-otlp-current-receiver.ts](../../src/vitest-otlp-current-receiver.ts)
- [src/vitest-otlp-collector-files.ts](../../src/vitest-otlp-collector-files.ts)
- [src/receive-otlp/environment.ts](../../src/receive-otlp/environment.ts)
- [src/telemetry/telemetry.ts](../../src/telemetry/telemetry.ts)
- [src/vitest-otlp-wait.boundary.test.ts](../../src/vitest-otlp-wait.boundary.test.ts)
- [src/vitest-otlp-subprocess.boundary.test.ts](../../src/vitest-otlp-subprocess.boundary.test.ts)
- [src/vitest-otlp-node-sdk.boundary.test.ts](../../src/vitest-otlp-node-sdk.boundary.test.ts)
- [src/vitest-otlp-effect.boundary.test.ts](../../src/vitest-otlp-effect.boundary.test.ts)
