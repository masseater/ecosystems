import type { Logger } from "effect";
import {
  Context,
  Effect,
  Option,
  Predicate,
  References,
  Stream,
  String as Str,
  Tracer,
  pipe,
} from "effect";
import { HttpBody, HttpEffect, HttpServerResponse } from "effect/http";

import { createTailSampleBuffer } from "./buffer.ts";
import { formatWideEvent, shouldFlushTailSample } from "./decision.ts";
import type {
  TailSampleBuffer,
  TailSampleLogEntry,
  TailSampleSpanSummary,
  WideEvent,
} from "./decision.ts";
import { createOutcomeTracker } from "./outcome.ts";
import type { OutcomeSnapshot } from "./outcome.ts";
import { initialTraceIdOf, tailSamplingTracer } from "./tracer.ts";

export { createTailSampleBuffer } from "./buffer.ts";

/** @hime5 workers-otel.tail-sampling.effect-zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.head-method */
const HEAD = "HEAD";

/** @hime5 workers-otel.tail-sampling.no-content-status */
const NO_CONTENT = 204;

/** @hime5 workers-otel.tail-sampling.reset-content-status */
const RESET_CONTENT = 205;

/** @hime5 workers-otel.tail-sampling.not-modified-status */
const NOT_MODIFIED = 304;

/** @hime5 workers-otel.tail-sampling.bodiless-statuses */
const BODILESS_STATUSES: ReadonlySet<number> = new Set([NO_CONTENT, RESET_CONTENT, NOT_MODIFIED]);

/** @hime5 workers-otel.tail-sampling.current-tail-sample-buffer */
export const CurrentTailSampleBuffer = Context.Reference<Option.Option<TailSampleBuffer>>(
  "workers-otel/CurrentTailSampleBuffer",
  { defaultValue: () => Option.none() },
);

/** @hime5 workers-otel.tail-sampling.platform-trace-id */
export const PlatformTraceId = Context.Reference<Effect.Effect<Option.Option<string>>>(
  "workers-otel/PlatformTraceId",
  { defaultValue: () => Effect.succeedNone },
);

export const recordTailLog = (entry: TailSampleLogEntry): Effect.Effect<void> =>
  Effect.gen(function* appendLog() {
    const active = yield* CurrentTailSampleBuffer;
    if (Option.isSome(active)) {
      active.value.recordLog(entry);
    }
  });

export const recordTailSpan = (summary: TailSampleSpanSummary): Effect.Effect<void> =>
  Effect.gen(function* appendSpan() {
    const active = yield* CurrentTailSampleBuffer;
    if (Option.isSome(active)) {
      active.value.recordSpan(summary);
    }
  });

/** @hime5 workers-otel.tail-sampling.tail-sampling-options */
export interface TailSamplingOptions {
  readonly service: string;
  readonly route?: string;
  readonly method?: string;
  readonly statusCode?: number;
  readonly slowThresholdMs?: number;
  readonly tailSampleRate?: number;
  readonly verifyMarker?: string | boolean | null | undefined;
  readonly traceId?: string;
  readonly sampleRoll?: () => number;
  readonly now?: () => number;
  readonly onFlush?: (event: WideEvent) => void;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

const normalizedVerifyMarker = (
  marker: string | boolean | null | undefined,
): Option.Option<string> => {
  if (Predicate.isBoolean(marker)) {
    if (marker) {
      return Option.some("true");
    }
    return Option.none();
  }
  if (Predicate.isString(marker)) {
    const trimmed = Str.trim(marker);
    if (trimmed.length > ZERO) {
      return Option.some(trimmed);
    }
  }
  return Option.none();
};

const emitWideEvent = (
  event: WideEvent,
  onFlush: ((entry: WideEvent) => void) | undefined,
): Effect.Effect<void> => {
  if (Predicate.isNotUndefined(onFlush)) {
    return Effect.sync(() => {
      onFlush(event);
    });
  }
  return Effect.logInfo("wide_event").pipe(Effect.annotateLogs({ ...event }));
};

const optionalFieldOf = <Value>(
  key: string,
  value: Option.Option<Value>,
): Readonly<Record<string, Value>> =>
  Option.match(value, { onNone: () => ({}), onSome: (present) => ({ [key]: present }) });

/** @hime5 workers-otel.tail-sampling.flush-context */
interface FlushContext {
  readonly options: TailSamplingOptions;
  readonly buffer: TailSampleBuffer;
  readonly startedAt: number;
  readonly readOutcome: () => OutcomeSnapshot;
}

/** @hime5 workers-otel.tail-sampling.timing */
type Timing = Readonly<{
  durationMs: number;
  streamMs: Option.Option<number>;
  finishedAt: number;
}>;

const buildWideEvent = (
  { options, buffer }: FlushContext,
  outcome: OutcomeSnapshot,
  timing: Timing,
): WideEvent =>
  formatWideEvent({
    service: options.service,
    ...optionalFieldOf("route", Option.fromUndefinedOr(options.route)),
    ...optionalFieldOf("method", Option.fromUndefinedOr(options.method)),
    ...optionalFieldOf("statusCode", Option.fromUndefinedOr(outcome.statusCode)),
    durationMs: timing.durationMs,
    ...optionalFieldOf("streamMs", timing.streamMs),
    hasError: outcome.hasError,
    ...optionalFieldOf("verifyMarker", normalizedVerifyMarker(options.verifyMarker)),
    ...optionalFieldOf("traceId", outcome.traceId),
    timestampMs: timing.finishedAt,
    logs: buffer.logs(),
    spans: buffer.spans(),
    droppedLogs: buffer.droppedLogs(),
    droppedSpans: buffer.droppedSpans(),
    ...optionalFieldOf("attributes", Option.fromUndefinedOr(options.attributes)),
  });

const timingOf = (
  { options, startedAt }: FlushContext,
  { respondedAt }: OutcomeSnapshot,
  streamed: boolean,
): Timing => {
  const finishedAt = (options.now ?? Date.now)();
  const responded = Option.getOrElse(respondedAt, () => finishedAt);
  return {
    durationMs: Math.max(ZERO, responded - startedAt),
    streamMs: pipe(
      respondedAt,
      Option.filter(() => streamed),
      Option.map((at) => Math.max(ZERO, finishedAt - at)),
    ),
    finishedAt,
  };
};

const buildFlushEffect =
  (context: FlushContext) =>
  (streamed: boolean): Effect.Effect<void> =>
    Effect.suspend(() => {
      const { options } = context;
      const outcome = context.readOutcome();
      const timing = timingOf(context, outcome, streamed);
      const shouldFlush = shouldFlushTailSample({
        hasError: outcome.hasError,
        statusCode: outcome.statusCode,
        durationMs: timing.durationMs,
        ...optionalFieldOf("slowThresholdMs", Option.fromUndefinedOr(options.slowThresholdMs)),
        verifyMarker: options.verifyMarker,
        sampleRoll: (options.sampleRoll ?? Math.random)(),
        ...optionalFieldOf("tailSampleRate", Option.fromUndefinedOr(options.tailSampleRate)),
      });
      if (!shouldFlush) {
        return Effect.void;
      }
      return emitWideEvent(buildWideEvent(context, outcome, timing), options.onFlush);
    });

/** @hime5 workers-otel.tail-sampling.deferred-flush */
interface DeferredFlush {
  readonly flush: Effect.Effect<void>;
  readonly unread: Effect.Effect<void>;
  readonly defer: () => void;
  readonly unlessDeferred: Effect.Effect<void>;
}

const deferredFlush = (flushOf: (streamed: boolean) => Effect.Effect<void>): DeferredFlush => {
  let deferred = false;
  let flushed = false;
  const once = (streamed: boolean): Effect.Effect<void> =>
    Effect.suspend(() => {
      if (flushed) {
        return Effect.void;
      }
      flushed = true;
      return flushOf(streamed);
    });
  const unread = once(false);
  return {
    flush: once(true),
    unread,
    defer: (): void => {
      deferred = true;
    },
    unlessDeferred: Effect.suspend(() => {
      if (deferred) {
        return Effect.void;
      }
      return unread;
    }),
  };
};

const isBodyRead = (
  { method }: Readonly<{ method: string }>,
  { status, body }: HttpServerResponse.HttpServerResponse,
): boolean => method !== HEAD && !BODILESS_STATUSES.has(status) && body instanceof HttpBody.Stream;

const flushUnread =
  (pending: DeferredFlush): HttpEffect.PreResponseHandler =>
  (request, response) =>
    Effect.suspend(() => {
      if (isBodyRead(request, response)) {
        return Effect.void;
      }
      return pending.unread;
    }).pipe(Effect.as(response));

const withBody = <Success extends object>(value: Success, body: HttpBody.HttpBody): Success =>
  Object.assign(HttpServerResponse.empty(), value, { body });

const flushAtStreamEnd =
  (pending: DeferredFlush) =>
  <Success>(value: Success): Effect.Effect<Success> =>
    Effect.withFiber((fiber) => {
      if (!HttpServerResponse.isHttpServerResponse(value)) {
        return Effect.succeed(value);
      }
      const { body } = value;
      if (!(body instanceof HttpBody.Stream)) {
        return Effect.succeed(value);
      }
      pending.defer();
      HttpEffect.appendPreResponseHandlerUnsafe(fiber.context, flushUnread(pending));
      const flushed = body.stream.pipe(Stream.ensuring(pending.flush));
      return Effect.succeed(
        withBody(value, HttpBody.stream(flushed, body.contentType, body.contentLength)),
      );
    });

const traceIdAtStart = (explicit: string | undefined): Effect.Effect<Option.Option<string>> =>
  Effect.all([Effect.flatten(PlatformTraceId), Effect.option(Effect.currentSpan)], {
    concurrency: 1,
  }).pipe(Effect.map(([platform, current]) => initialTraceIdOf(explicit, platform, current)));

export const withTailSampling =
  (options: TailSamplingOptions) =>
  <Success, Failure, Requirements>(
    effect: Effect.Effect<Success, Failure, Requirements>,
  ): Effect.Effect<Success, Failure, Requirements> =>
    Effect.gen(function* runSampled() {
      const initialTraceId = yield* traceIdAtStart(options.traceId);
      const parentTracer = yield* Effect.tracer;
      const now = options.now ?? Date.now;
      const buffer = createTailSampleBuffer();
      const startedAt = now();
      const tracker = createOutcomeTracker(
        buffer,
        { status: options.statusCode, traceId: initialTraceId },
        now,
      );
      const tracer = tailSamplingTracer(parentTracer, buffer, tracker.recordSpanTraceId);
      const loggers = new Set<Logger.Logger<unknown, unknown>>([tracker.logger]);
      const pending = deferredFlush(
        buildFlushEffect({ options, buffer, startedAt, readOutcome: tracker.read }),
      );
      return yield* effect.pipe(
        Effect.onExit(tracker.onExit),
        Effect.provideService(Tracer.Tracer, tracer),
        Effect.provideService(CurrentTailSampleBuffer, Option.some(buffer)),
        Effect.provideService(References.CurrentLoggers, loggers),
        Effect.flatMap(flushAtStreamEnd(pending)),
        Effect.ensuring(pending.unlessDeferred),
      );
    });
