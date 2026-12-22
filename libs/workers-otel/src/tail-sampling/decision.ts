import { Option, Predicate, String as Str, pipe } from "effect";

import type { ExceptionFields, RepeatedFields } from "#/exception/index.ts";

/** @hime5 workers-otel.tail-sampling.trace-verify-header */
export const TRACE_VERIFY_HEADER = "x-trace-verify";

/** @hime5 workers-otel.tail-sampling.default-tail-sample-rate */
export const DEFAULT_TAIL_SAMPLE_RATE = 0.01;

/** @hime5 workers-otel.tail-sampling.default-slow-threshold-ms */
export const DEFAULT_SLOW_THRESHOLD_MS = 1000;

/** @hime5 workers-otel.tail-sampling.error-status-threshold */
const ERROR_STATUS_THRESHOLD = 400;

/** @hime5 workers-otel.tail-sampling.zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.tail-sample-decision-input */
export interface TailSampleDecisionInput {
  readonly hasError: boolean;
  readonly statusCode: number | undefined;
  readonly durationMs: number;
  readonly slowThresholdMs?: number;
  readonly verifyMarker?: string | boolean | null | undefined;
  readonly sampleRoll: number;
  readonly tailSampleRate?: number;
}

export const verifyMarkerIn = <Marker>(read: (name: string) => Marker): Marker =>
  read(TRACE_VERIFY_HEADER);

const hasVerifyMarker = (marker: string | boolean | null | undefined): boolean => {
  if (Predicate.isBoolean(marker)) {
    return marker;
  }
  if (Predicate.isString(marker)) {
    return Str.trim(marker).length > ZERO;
  }
  return false;
};

export const shouldFlushTailSample = ({
  hasError,
  statusCode,
  durationMs,
  slowThresholdMs = DEFAULT_SLOW_THRESHOLD_MS,
  verifyMarker,
  sampleRoll,
  tailSampleRate = DEFAULT_TAIL_SAMPLE_RATE,
}: TailSampleDecisionInput): boolean =>
  hasError ||
  (Predicate.isNotUndefined(statusCode) && statusCode >= ERROR_STATUS_THRESHOLD) ||
  durationMs >= slowThresholdMs ||
  hasVerifyMarker(verifyMarker) ||
  sampleRoll < tailSampleRate;

/** @hime5 workers-otel.tail-sampling.tail-sample-log-entry */
export type TailSampleLogEntry = Readonly<{
  level: string;
  message: string;
  timestampMs: number;
  annotations?: Readonly<Record<string, unknown>>;
}> &
  Partial<ExceptionFields> &
  Partial<RepeatedFields>;

/** @hime5 workers-otel.tail-sampling.tail-sample-span-summary */
export interface TailSampleSpanSummary {
  readonly name: string;
  readonly durationMs: number;
  readonly status: "ok" | "error";
  readonly attributes?: Readonly<Record<string, unknown>>;
}

/** @hime5 workers-otel.tail-sampling.wide-event-input */
export interface WideEventInput {
  readonly service: string;
  readonly route?: string;
  readonly method?: string;
  readonly statusCode?: number;
  readonly durationMs: number;
  readonly streamMs?: number;
  readonly hasError: boolean;
  readonly verifyMarker?: string;
  readonly traceId?: string;
  readonly timestampMs: number;
  readonly logs: readonly TailSampleLogEntry[];
  readonly spans: readonly TailSampleSpanSummary[];
  readonly droppedLogs?: number;
  readonly droppedSpans?: number;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

/** @hime5 workers-otel.tail-sampling.wide-event */
export interface WideEvent extends WideEventInput {
  readonly event: "wide_event";
}

/** @hime5 workers-otel.tail-sampling.tail-sample-buffer */
export interface TailSampleBuffer {
  readonly recordLog: (entry: TailSampleLogEntry) => void;
  readonly recordSpan: (summary: TailSampleSpanSummary) => void;
  readonly logs: () => readonly TailSampleLogEntry[];
  readonly spans: () => readonly TailSampleSpanSummary[];
  readonly droppedLogs: () => number;
  readonly droppedSpans: () => number;
}

const optionalField = <Value>(
  key: string,
  value: Value | undefined,
): Readonly<Record<string, Value>> =>
  pipe(
    Option.fromUndefinedOr(value),
    Option.match({ onNone: () => ({}), onSome: (present) => ({ [key]: present }) }),
  );

const optionalCount = (key: string, count: number | undefined): Readonly<Record<string, number>> =>
  optionalField(
    key,
    pipe(
      Option.fromUndefinedOr(count),
      Option.filter((value) => value > ZERO),
      Option.getOrUndefined,
    ),
  );

export const formatWideEvent = (input: WideEventInput): WideEvent => ({
  event: "wide_event",
  service: input.service,
  ...optionalField("route", input.route),
  ...optionalField("method", input.method),
  ...optionalField("statusCode", input.statusCode),
  durationMs: Math.max(ZERO, input.durationMs),
  ...optionalField("streamMs", input.streamMs),
  hasError: input.hasError,
  ...optionalField("verifyMarker", input.verifyMarker),
  ...optionalField("traceId", input.traceId),
  timestampMs: input.timestampMs,
  logs: input.logs,
  spans: input.spans,
  ...optionalCount("droppedLogs", input.droppedLogs),
  ...optionalCount("droppedSpans", input.droppedSpans),
  ...optionalField("attributes", input.attributes),
});
