import { Effect, Option, Record as Rec, Scope } from "effect";
import { inject, vi } from "vite-plus/test";

import { receiverEnvironmentNow, startReceiver } from "#/receive-otlp/index.ts";
import { FORWARD_KEY } from "#/semconv/index.ts";

import { currentReceiver, setReceiver } from "./vitest-otlp-current-receiver.ts";

const forwardOrigins = Option.getOrElse(Option.fromNullishOr(inject(FORWARD_KEY)), () => []);

const started = startReceiver(forwardOrigins).pipe(
  Scope.provide(Scope.makeUnsafe()),
  Effect.tap((receiver) =>
    Effect.sync(() => {
      setReceiver(Option.some(receiver));
    }),
  ),
);

const receiver = await currentReceiver.pipe(
  Effect.catchTag("ReceiverNotRunning", () => started),
  Effect.tap((found) => found.clear),
  Effect.runPromise,
);
const environment = await Effect.runPromise(receiverEnvironmentNow(receiver.address));
for (const [name, value] of Rec.toEntries(environment)) {
  vi.stubEnv(name, value);
}
