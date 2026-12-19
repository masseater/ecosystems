import type { Profiler } from "node:inspector";

import {
  Array as Arr,
  Config,
  Context,
  Duration,
  Effect,
  Option,
  Predicate,
  Schema,
  Tracer,
  pipe,
} from "effect";
import type { Fiber, Scope } from "effect";
import { Hex } from "effect/encoding";
import { HttpBody } from "effect/http";
import type { HttpClient } from "effect/http";
import { OtlpExporter, OtlpResource } from "effect/observability";

import { startCpuProfiler } from "./cpu-profile.ts";
import type { CpuProfiler } from "./cpu-profile.ts";
import { profilesRequest, systemClock } from "./otlp-profile.ts";
import { SpanTimeline } from "./span-timeline.ts";

/** @hime5 node-repo.process-profile.interval-micros */
const INTERVAL_MICROS = 10_000;

/** @hime5 node-repo.process-profile.window */
const WINDOW = "1 minute";

/** @hime5 node-repo.process-profile.shutdown-timeout */
const SHUTDOWN_TIMEOUT = "3 seconds";

/** @hime5 node-repo.process-profile.exporter-label */
const EXPORTER_LABEL = "OtlpProfiler";

/** @hime5 node-repo.process-profile.profile-id-bytes */
const PROFILE_ID_BYTES = 16;

/** @hime5 node-repo.process-profile.batch-size */
const BATCH_SIZE = 1;

/**
 * @hime5 node-repo.process-profile.exporter-services
 * @internal
 */
export type ExporterServices = HttpClient.HttpClient | OtlpExporter.Flusher;

const headersAt = (name: string): Config.Config<Readonly<Record<string, string>>> =>
  Config.Record(Schema.String, Schema.StringFromUriComponent, name);

/** @hime5 node-repo.process-profile.profiles-endpoint */
const profilesEndpoint = Config.option(Config.URL("OTEL_EXPORTER_OTLP_PROFILES_ENDPOINT"));

/** @hime5 node-repo.process-profile.profiles-headers */
const profilesHeaders = headersAt("OTEL_EXPORTER_OTLP_PROFILES_HEADERS").pipe(
  Config.orElse(() => headersAt("OTEL_EXPORTER_OTLP_HEADERS")),
  Config.withDefault({}),
);

const hooked = (tracer: Tracer.Tracer, timeline: SpanTimeline): Tracer.Tracer =>
  Tracer.make({
    span: (options) => tracer.span(options),
    context: <Value>(
      primitive: Tracer.EffectPrimitive<Value>,
      fiber: Fiber.Fiber<unknown, unknown>,
    ): Value => {
      timeline.observe(fiber.cache.span);
      if (Predicate.isUndefined(tracer.context)) {
        return primitive["~effect/Effect/evaluate"](fiber);
      }
      return tracer.context(primitive, fiber);
    },
  });

const newProfileId = (): string =>
  Hex.encode(crypto.getRandomValues(new Uint8Array(PROFILE_ID_BYTES)));

const bodyOf = (
  requests: readonly unknown[],
): readonly [HttpBody.HttpBody, Effect.Effect<void>] => [
  pipe(requests, Arr.head, Option.getOrUndefined, HttpBody.jsonUnsafe),
  Effect.void,
];

const exporterOf = Effect.fnUntraced(function* exporterOf(url: URL) {
  const headers = yield* Effect.orElseSucceed(profilesHeaders, () => ({}));
  return yield* OtlpExporter.make({
    url: url.href,
    headers,
    label: EXPORTER_LABEL,
    exportInterval: Duration.infinity,
    maxBatchSize: BATCH_SIZE,
    body: bodyOf,
    shutdownTimeout: SHUTDOWN_TIMEOUT,
  });
});

const windowSender = Effect.fnUntraced(function* windowSender(
  serviceName: string,
  url: URL,
  timeline: SpanTimeline,
) {
  const exporter = yield* exporterOf(url);
  const resource = yield* OtlpResource.fromConfig({ serviceName });
  const clock = systemClock();
  return (profile: Profiler.Profile): void => {
    exporter.push(
      profilesRequest({
        profile,
        window: timeline.take(),
        clock,
        resource,
        profileId: newProfileId(),
        periodMicros: INTERVAL_MICROS,
      }),
    );
  };
});

const sendWindow = (
  profiler: CpuProfiler,
  send: (profile: Profiler.Profile) => void,
): Effect.Effect<void> => profiler.cut.pipe(Effect.map(send), Effect.uninterruptible);

const startProfiling = Effect.fnUntraced(function* startProfiling(
  serviceName: string,
  url: URL,
  context: Context.Context<ExporterServices>,
) {
  const timeline = new SpanTimeline(() => performance.now());
  const send = yield* windowSender(serviceName, url, timeline).pipe(Effect.provideContext(context));
  const profiler = yield* startCpuProfiler(INTERVAL_MICROS);
  yield* Effect.addFinalizer(() => profiler.stop.pipe(Effect.map(send)));
  yield* Effect.sleep(WINDOW).pipe(
    Effect.andThen(sendWindow(profiler, send)),
    Effect.forever,
    Effect.forkScoped,
  );
  return hooked(Context.get(context, Tracer.Tracer), timeline);
});

/** @internal */
export const profiled =
  (serviceName: string) =>
  <Services>(
    context: Context.Context<Services | ExporterServices>,
  ): Effect.Effect<Context.Context<Services | ExporterServices>, never, Scope.Scope> =>
    Effect.gen(function* profiledContext() {
      const url = yield* Effect.orElseSucceed(profilesEndpoint, Option.none);
      if (Option.isNone(url)) {
        return context;
      }
      const tracer = yield* startProfiling(serviceName, url.value, context);
      return Context.add(context, Tracer.Tracer, tracer);
    });
