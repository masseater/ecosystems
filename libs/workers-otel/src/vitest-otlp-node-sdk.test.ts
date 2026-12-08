import { logs, metrics, trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { Array, Effect, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { shutDownAndUnregister } from "./node-sdk.test.support.ts";
import { waitForLogs, waitForMetrics, waitForSpans } from "./vitest-otlp.ts";

/**
 * Attributes attached to every emitted signal so the test can recognize them on the receiver.
 * @hime5 workers-otel.test.vitest-otlp-node-sdk.order
 */
const ORDER = { "order.id": "o-1" };

/**
 * Amount the orders counter is incremented by.
 * @hime5 workers-otel.test.vitest-otlp-node-sdk.one-order
 */
const ONE_ORDER = 1;

/**
 * Emits a span, a log and a counter for a card payment through the global OpenTelemetry API.
 * @hime5 workers-otel.test.vitest-otlp-node-sdk.emit-checkout
 */
const emitCheckout = Effect.sync(() => {
  trace.getTracer("checkout").startActiveSpan("charge card", (span) => {
    span.setAttributes(ORDER);
    span.end();
  });
  logs.getLogger("checkout").emit({ body: "card charged", attributes: ORDER });
  metrics.getMeter("checkout").createCounter("orders").add(ONE_ORDER, { region: "jp" });
});

test("NodeSDK configured only from the environment exports all three signals", () =>
  Effect.gen(function* nodeSdk() {
    const sdk = new NodeSDK({ serviceName: "node-sdk-test" });
    sdk.start();
    yield* emitCheckout;
    yield* shutDownAndUnregister(sdk);

    const receivedSpans = yield* waitForSpans({ where: (span) => span.name === "charge card" });

    expect(receivedSpans).toMatchObject([
      {
        attributes: ORDER,
        resource: { "service.name": "node-sdk-test" },
        scope: { name: "checkout" },
      },
    ]);

    const receivedLogs = yield* waitForLogs({ where: (log) => log.body === "card charged" });

    expect(Option.map(Array.head(receivedLogs), (log) => log.attributes)).toStrictEqual(
      Option.some(ORDER),
    );

    const orders = yield* waitForMetrics({ where: (metric) => metric.name === "orders" });

    expect(orders).toMatchObject([{ type: "sum", dataPoints: [{ attributes: { region: "jp" } }] }]);
  }).pipe(Effect.runPromise));
