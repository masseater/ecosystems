import { describe, expect, it } from "@effect/vitest";
import {
  Array as Arr,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Predicate,
  String as Str,
  Tracer,
  pipe,
} from "effect";
import type { Cause, Fiber, Scope } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpBody, HttpClientRequest } from "effect/http";
import { OtlpExporter } from "effect/observability";

import { profiled } from "./profiler.ts";

/** @hime5 node-repo.test.profiler.endpoint */
const ENDPOINT = "http://collector.test:4318";

/** @hime5 node-repo.test.profiler.profiles-endpoint */
const PROFILES_ENDPOINT = `${ENDPOINT}/v1development/profiles`;

/** @hime5 node-repo.test.profiler.busy-millis */
const BUSY_MILLIS = 120;

/** @hime5 node-repo.test.profiler.one-call */
const ONE_CALL = 1;

/** @hime5 node-repo.test.profiler.no-calls */
const NO_CALLS = 0;

/** @hime5 node-repo.test.profiler.sent */
interface Sent {
  readonly url: string;
  readonly body: string;
}

/** @hime5 node-repo.test.profiler.outcome */
interface Outcome {
  readonly sent: readonly Sent[];
  readonly spanId: string;
}

/** @hime5 node-repo.test.profiler.counted */
interface Counted {
  readonly tracer: Tracer.Tracer;
  readonly calls: () => number;
}

const busy = Effect.fn(function* busy() {
  const span = yield* Effect.currentSpan;
  yield* Effect.sync(() => {
    const end = performance.now() + BUSY_MILLIS;
    let total = 0;
    while (performance.now() < end) {
      total += Math.sqrt(performance.now());
    }
    return total;
  });
  return span.spanId;
});

const textOf = (body: HttpBody.HttpBody): string =>
  pipe(
    Option.liftPredicate(body, Predicate.hasProperty("body")),
    Option.map(({ body: bytes }) => bytes),
    Option.filter(Predicate.isUint8Array),
    Option.map((bytes) => new TextDecoder().decode(bytes)),
    Option.getOrElse(() => ""),
  );

const profiledRun = Effect.fn(
  function* profiledRun(
    tracer: Tracer.Tracer,
  ): Effect.fn.Return<Outcome, Cause.NoSuchElementError, Scope.Scope> {
    const sent: Sent[] = [];
    const client = HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
      Effect.sync(() => {
        sent.push({ url: request.url, body: textOf(request.body) });
        return HttpClientResponse.fromWeb(request, new Response("{}"));
      }),
    );
    const base = yield* Layer.build(OtlpExporter.layerFlusher);
    const context = base.pipe(
      Context.add(HttpClient.HttpClient, client),
      Context.add(Tracer.Tracer, tracer),
    );
    const spanId = yield* profiled("profiled-test", context).pipe(
      Effect.flatMap((ready) => busy().pipe(Effect.provideContext(ready))),
      Effect.scoped,
    );
    return { sent, spanId };
  },
  Effect.scoped,
  Effect.orDie,
);

const run = (
  tracer: Tracer.Tracer,
  environment: Readonly<Record<string, string>>,
): Effect.Effect<Outcome> =>
  Effect.provideService(
    profiledRun(tracer),
    ConfigProvider.ConfigProvider,
    ConfigProvider.fromUnknown(environment),
  );

const exportingTracer = (): Tracer.Tracer =>
  Tracer.make({ span: (options) => new Tracer.NativeSpan(options) });

const countingTracer = (): Counted => {
  let count = NO_CALLS;
  const tracer = Tracer.make({
    span: (options) => new Tracer.NativeSpan(options),
    context: <Value>(
      primitive: Tracer.EffectPrimitive<Value>,
      fiber: Fiber.Fiber<unknown, unknown>,
    ): Value => {
      count += ONE_CALL;
      return primitive["~effect/Effect/evaluate"](fiber);
    },
  });
  return { tracer, calls: () => count };
};

describe("profiled", () => {
  it.effect("sends a profile that links samples to the span that ran them", () =>
    Effect.gen(function* linksSamples() {
      const { sent, spanId } = yield* run(exportingTracer(), {
        OTEL_EXPORTER_OTLP_PROFILES_ENDPOINT: PROFILES_ENDPOINT,
      });

      expect(
        pipe(
          sent,
          Arr.map(({ url, body }) => [url, Str.includes(spanId)(body)]),
        ),
      ).toStrictEqual([[PROFILES_ENDPOINT, true]]);
    }),
  );

  it.effect("stays off while only the endpoint shared by all signals is set", () =>
    Effect.gen(function* staysOff() {
      const { sent } = yield* run(exportingTracer(), { OTEL_EXPORTER_OTLP_ENDPOINT: ENDPOINT });

      expect(sent).toStrictEqual([]);
    }),
  );

  it.effect("keeps calling the hook of the tracer it wraps", () =>
    Effect.gen(function* keepsHook() {
      const counted = countingTracer();
      yield* run(counted.tracer, { OTEL_EXPORTER_OTLP_PROFILES_ENDPOINT: PROFILES_ENDPOINT });

      expect(counted.calls()).toBeGreaterThan(NO_CALLS);
    }),
  );
});
