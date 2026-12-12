import {
  Context,
  Effect,
  Exit,
  Inspectable,
  Logger,
  Option,
  Predicate,
  Record as Rec,
  References,
  Schema,
  String as Str,
  Tracer,
  pipe,
} from "effect";

import { formatWideEvent, shouldFlushTailSample } from "./decision.ts";
import type { TailSampleLogEntry, TailSampleSpanSummary, WideEvent } from "./decision.ts";
import { initialTraceIdOf, tailSamplingTracer } from "./tracer.ts";

/** @hime5 workers-otel.tail-sampling.default-ok-status */
const DEFAULT_OK_STATUS = 200;

/** @hime5 workers-otel.tail-sampling.default-error-status */
const DEFAULT_ERROR_STATUS = 500;

/** @hime5 workers-otel.tail-sampling.effect-zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.status-carrier */
const StatusCarrier = Schema.Struct({ status: Schema.Finite });

const decodeStatusCarrier = Schema.decodeUnknownOption(StatusCarrier);

/** @hime5 workers-otel.tail-sampling.tail-sample-buffer */
export interface TailSampleBuffer {
  readonly recordLog: (entry: TailSampleLogEntry) => void;
  readonly recordSpan: (summary: TailSampleSpanSummary) => void;
  readonly logs: () => readonly TailSampleLogEntry[];
  readonly spans: () => readonly TailSampleSpanSummary[];
}

export const createTailSampleBuffer = (): TailSampleBuffer => {
  const logEntries: TailSampleLogEntry[] = [];
  const spanSummaries: TailSampleSpanSummary[] = [];
  return {
    recordLog: (entry): void => {
      logEntries.push(entry);
    },
    recordSpan: (summary): void => {
      spanSummaries.push(summary);
    },
    logs: (): readonly TailSampleLogEntry[] => [...logEntries],
    spans: (): readonly TailSampleSpanSummary[] => [...spanSummaries],
  };
};

/** @hime5 workers-otel.tail-sampling.current-tail-sample-buffer */
export const CurrentTailSampleBuffer = Context.Reference<Option.Option<TailSampleBuffer>>(
  "workers-otel/CurrentTailSampleBuffer",
  { defaultValue: () => Option.none() },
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

const responseStatusOf = (value: unknown): Option.Option<number> => {
  if (value instanceof Response) {
    return Option.some(value.status);
  }
  return pipe(
    decodeStatusCarrier(value),
    Option.map(({ status }) => status),
  );
};

const defaultStatus = (hasError: boolean): number => {
  if (hasError) {
    return DEFAULT_ERROR_STATUS;
  }
  return DEFAULT_OK_STATUS;
};

const bufferLogger = (buffer: TailSampleBuffer): Logger.Logger<unknown, void> =>
  Logger.make(({ logLevel, message, date, fiber }) => {
    const rawAnnotations = fiber.getRef(References.CurrentLogAnnotations);
    if (Rec.keys(rawAnnotations).length > ZERO) {
      buffer.recordLog({
        level: logLevel,
        message: Inspectable.toStringUnknown(message),
        timestampMs: date.getTime(),
        annotations: rawAnnotations,
      });
      return;
    }
    buffer.recordLog({
      level: logLevel,
      message: Inspectable.toStringUnknown(message),
      timestampMs: date.getTime(),
    });
  });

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

/** @hime5 workers-otel.tail-sampling.outcome-snapshot */
interface OutcomeSnapshot {
  readonly hasError: boolean;
  readonly statusCode: number | undefined;
  readonly traceId: Option.Option<string>;
}

/** @hime5 workers-otel.tail-sampling.flush-context */
interface FlushContext {
  readonly options: TailSamplingOptions;
  readonly buffer: TailSampleBuffer;
  readonly startedAt: number;
  readonly readOutcome: () => OutcomeSnapshot;
}

const buildWideEvent = (
  options: TailSamplingOptions,
  buffer: TailSampleBuffer,
  timing: Readonly<{
    statusCode: number;
    durationMs: number;
    hasError: boolean;
    finishedAt: number;
    traceId: Option.Option<string>;
  }>,
): WideEvent =>
  formatWideEvent({
    service: options.service,
    ...optionalFieldOf("route", Option.fromUndefinedOr(options.route)),
    ...optionalFieldOf("method", Option.fromUndefinedOr(options.method)),
    statusCode: timing.statusCode,
    durationMs: timing.durationMs,
    hasError: timing.hasError,
    ...optionalFieldOf("verifyMarker", normalizedVerifyMarker(options.verifyMarker)),
    ...optionalFieldOf("traceId", timing.traceId),
    timestampMs: timing.finishedAt,
    logs: buffer.logs(),
    spans: buffer.spans(),
    ...optionalFieldOf("attributes", Option.fromUndefinedOr(options.attributes)),
  });

const buildFlushEffect = ({
  options,
  buffer,
  startedAt,
  readOutcome,
}: FlushContext): Effect.Effect<void> =>
  Effect.suspend(() => {
    const outcome = readOutcome();
    const finishedAt = (options.now ?? Date.now)();
    const durationMs = Math.max(ZERO, finishedAt - startedAt);
    const statusCode = outcome.statusCode ?? defaultStatus(outcome.hasError);
    const shouldFlush = shouldFlushTailSample({
      hasError: outcome.hasError,
      statusCode,
      durationMs,
      ...optionalFieldOf("slowThresholdMs", Option.fromUndefinedOr(options.slowThresholdMs)),
      verifyMarker: options.verifyMarker,
      sampleRoll: (options.sampleRoll ?? Math.random)(),
      ...optionalFieldOf("tailSampleRate", Option.fromUndefinedOr(options.tailSampleRate)),
    });
    if (!shouldFlush) {
      return Effect.void;
    }
    const wideEvent = buildWideEvent(options, buffer, {
      statusCode,
      durationMs,
      hasError: outcome.hasError,
      finishedAt,
      traceId: outcome.traceId,
    });
    return emitWideEvent(wideEvent, options.onFlush);
  });

const createOutcomeTracker = (
  initialStatus: number | undefined,
  initialTraceId: Option.Option<string>,
): Readonly<{
  read: () => OutcomeSnapshot;
  recordSpanTraceId: (spanTraceId: string) => void;
  onExit: <Success, Failure>(exit: Exit.Exit<Success, Failure>) => Effect.Effect<void>;
}> => {
  let hasError = false;
  let statusCode = initialStatus;
  let traceId = initialTraceId;
  return {
    read: () => ({ hasError, statusCode, traceId }),
    recordSpanTraceId: (spanTraceId): void => {
      if (Option.isNone(traceId)) {
        traceId = Option.some(spanTraceId);
      }
    },
    onExit: (exit) =>
      Effect.sync(() => {
        if (Exit.isFailure(exit)) {
          hasError = true;
          return;
        }
        const detected = responseStatusOf(exit.value);
        if (Option.isSome(detected)) {
          statusCode = detected.value;
        }
      }),
  };
};

export const withTailSampling =
  (options: TailSamplingOptions) =>
  <Success, Failure, Requirements>(
    effect: Effect.Effect<Success, Failure, Requirements>,
  ): Effect.Effect<Success, Failure, Requirements> =>
    Effect.gen(function* runSampled() {
      const parentSpan = yield* Effect.option(Effect.currentSpan);
      const parentTracer = yield* Effect.tracer;
      const now = options.now ?? Date.now;
      const buffer = createTailSampleBuffer();
      const startedAt = now();
      const tracker = createOutcomeTracker(
        options.statusCode,
        initialTraceIdOf(options.traceId, parentSpan),
      );
      const tracer = tailSamplingTracer(parentTracer, buffer, tracker.recordSpanTraceId);
      const loggers = new Set<Logger.Logger<unknown, unknown>>([bufferLogger(buffer)]);
      const flush = buildFlushEffect({ options, buffer, startedAt, readOutcome: tracker.read });
      return yield* effect.pipe(
        Effect.onExit(tracker.onExit),
        Effect.provideService(Tracer.Tracer, tracer),
        Effect.provideService(CurrentTailSampleBuffer, Option.some(buffer)),
        Effect.provideService(References.CurrentLoggers, loggers),
        Effect.ensuring(flush),
      );
    });
