import { Effect, Option, Record as Rec, Scope } from "effect";
import { inject, vi } from "vite-plus/test";

import { receiverEnvironmentNow, startReceiver } from "#/receive-otlp/index.ts";
import { FORWARD_KEY } from "#/semconv/index.ts";

import { currentReceiver, setReceiver } from "./vitest-otlp-current-receiver.ts";

/** @hime5 workers-otel.vitest-otlp-setup.forward-origins Origins the global setup asked the receiver to forward telemetry to, or none. */
const forwardOrigins = Option.getOrElse(Option.fromNullishOr(inject(FORWARD_KEY)), () => []);

/** @hime5 workers-otel.vitest-otlp-setup.started Starts a fresh OTLP receiver for the test worker and records it as the current one. */
const started = startReceiver(forwardOrigins).pipe(
  Scope.provide(Scope.makeUnsafe()),
  Effect.tap((receiver) =>
    Effect.sync(() => {
      setReceiver(Option.some(receiver));
    }),
  ),
);

/** @hime5 workers-otel.vitest-otlp-setup.receiver OTLP receiver the tests export to, reused when already running and cleared of earlier telemetry. */
const receiver = await currentReceiver.pipe(
  Effect.catchTag("ReceiverNotRunning", () => started),
  Effect.tap((found) => found.clear),
  Effect.runPromise,
);

/** @hime5 workers-otel.vitest-otlp-setup.environment Environment variables that point OpenTelemetry exporters at the receiver, stubbed into the test process. */
const environment = await Effect.runPromise(receiverEnvironmentNow(receiver.address));
for (const [name, value] of Rec.toEntries(environment)) {
  vi.stubEnv(name, value);
}
