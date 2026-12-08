import { Effect, Option, Record as Rec, Scope } from "effect";
import { inject, vi } from "vite-plus/test";

import { receiverEnvironmentNow, startReceiver } from "#/receive-otlp/index.ts";
import { FORWARD_KEY } from "#/semconv/index.ts";

import { currentReceiver, setReceiver } from "./vitest-otlp-current-receiver.ts";

/** @hime5 workers-otel.vitest-otlp-setup.forward-origins */
const forwardOrigins = Option.getOrElse(Option.fromNullishOr(inject(FORWARD_KEY)), () => []);

/** @hime5 workers-otel.vitest-otlp-setup.started */
const started = startReceiver(forwardOrigins).pipe(
  Scope.provide(Scope.makeUnsafe()),
  Effect.tap((receiver) =>
    Effect.sync(() => {
      setReceiver(Option.some(receiver));
    }),
  ),
);

/** @hime5 workers-otel.vitest-otlp-setup.receiver */
const receiver = await currentReceiver.pipe(
  Effect.catchTag("ReceiverNotRunning", () => started),
  Effect.tap((found) => found.clear),
  Effect.runPromise,
);

/** @hime5 workers-otel.vitest-otlp-setup.environment */
const environment = await Effect.runPromise(receiverEnvironmentNow(receiver.address));
for (const [name, value] of Rec.toEntries(environment)) {
  vi.stubEnv(name, value);
}
