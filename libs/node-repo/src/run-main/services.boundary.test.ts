import { describe, expect, it } from "@effect/vitest";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  Layer,
  Logger,
  Ref,
  Scheduler,
  Schema,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";

import { servicesOf } from "./services.ts";

/** @hime5 node-repo.test.run-main.services.burst */
const BURST = 10_000;

/** @hime5 node-repo.test.run-main.services.initial-count */
const INITIAL_COUNT = 0;

/** @hime5 node-repo.test.run-main.services.one-by-one */
const ONE_BY_ONE = { concurrency: 1, discard: true } as const;

/** @hime5 node-repo.test.run-main.services.environment */
const EXPORTING = {
  OTEL_TRACES_EXPORTER: "otlp",
  OTEL_LOGS_EXPORTER: "otlp",
  OTEL_METRICS_EXPORTER: "none",
  OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.test",
};

/** @hime5 node-repo.test.run-main.services.undecoded-records */
const UndecodedRecords = Schema.Array(Schema.Unknown);

/** @hime5 node-repo.test.run-main.services.span-scope */
const SpanScope = Schema.Struct({ spans: UndecodedRecords });

/** @hime5 node-repo.test.run-main.services.span-resource */
const SpanResource = Schema.Struct({ scopeSpans: SpanScope.pipe(Schema.Array) });

/** @hime5 node-repo.test.run-main.services.log-scope */
const LogScope = Schema.Struct({ logRecords: UndecodedRecords });

/** @hime5 node-repo.test.run-main.services.log-resource */
const LogResource = Schema.Struct({ scopeLogs: LogScope.pipe(Schema.Array) });

/** @hime5 node-repo.test.run-main.services.payload */
const Payload = Schema.Struct({
  resourceSpans: SpanResource.pipe(Schema.Array, Schema.optionalKey),
  resourceLogs: LogResource.pipe(Schema.Array, Schema.optionalKey),
}).pipe(Schema.fromJsonString);

const itemsIn = ({ resourceSpans = [], resourceLogs = [] }: typeof Payload.Type): number => {
  const spans = pipe(
    resourceSpans,
    Arr.flatMap(({ scopeSpans }) => scopeSpans),
    Arr.flatMap((scope) => scope.spans),
  );
  const logs = pipe(
    resourceLogs,
    Arr.flatMap(({ scopeLogs }) => scopeLogs),
    Arr.flatMap(({ logRecords }) => logRecords),
  );
  return spans.length + logs.length;
};

const arrivedFrom = Effect.fn(function* arrivedFrom(
  burst: Effect.Effect<void>,
  env: Readonly<Record<string, string>> = {},
) {
  const arrived = yield* Ref.make(INITIAL_COUNT);
  const surroundings = yield* Effect.context();
  const received = Effect.fn(function* received(request: Request) {
    const body = yield* Effect.promise(() => request.text());
    const payload = yield* Schema.decodeEffect(Payload)(body);
    yield* Ref.update(arrived, (total) => total + itemsIn(payload));
    return new Response("{}");
  });
  const collector: typeof globalThis.fetch = (input, init) =>
    Effect.runPromiseWith(surroundings)(received(new Request(input, init)));
  const environment = ConfigProvider.fromEnv({ env: { ...EXPORTING, ...env } });
  const services = servicesOf("burst").pipe(
    Layer.provide(Logger.layer([])),
    Layer.provide(ConfigProvider.layer(environment)),
  );
  yield* Layer.build(services).pipe(
    Effect.flatMap((context) => Effect.provideContext(burst, context)),
    Effect.scoped,
    Effect.provideService(FetchHttpClient.Fetch, collector),
  );
  return yield* Ref.get(arrived);
});

const atOnce = (item: Effect.Effect<void>): Effect.Effect<void> => {
  const items = Arr.makeBy(BURST, () => item);
  return Effect.all(items, ONE_BY_ONE).pipe(
    Effect.provideService(Scheduler.MaxOpsBeforeYield, Number.MAX_SAFE_INTEGER),
  );
};

/** @hime5 node-repo.test.run-main.services.span-burst */
const spanBurst = atOnce(Effect.void.pipe(Effect.withSpan("item")));

/** @hime5 node-repo.test.run-main.services.log-burst */
const logBurst = atOnce(Effect.log("item"));

describe("the telemetry of a command", () => {
  it.live("keeps every span of a burst", () =>
    Effect.gen(function* everySpan() {
      const arrived = yield* arrivedFrom(spanBurst);

      expect(arrived).toBe(BURST);
    }),
  );

  it.live("keeps every log of a burst", () =>
    Effect.gen(function* everyLog() {
      const arrived = yield* arrivedFrom(logBurst);

      expect(arrived).toBe(BURST);
    }),
  );

  it.live("leaves the size of the queue to the environment", () =>
    Effect.gen(function* limited() {
      const arrived = yield* arrivedFrom(spanBurst, { OTEL_BSP_MAX_QUEUE_SIZE: "3000" });

      expect(arrived).toBeLessThan(BURST);
    }),
  );
});
