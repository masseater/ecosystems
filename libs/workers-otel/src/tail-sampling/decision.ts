import { Option, Predicate, String as Str, pipe } from "effect";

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
  readonly statusCode: number;
  readonly durationMs: number;
  readonly slowThresholdMs?: number;
  readonly verifyMarker?: string | boolean | null | undefined;
  readonly sampleRoll: number;
  readonly tailSampleRate?: number;
}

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
  statusCode >= ERROR_STATUS_THRESHOLD ||
  durationMs >= slowThresholdMs ||
  hasVerifyMarker(verifyMarker) ||
  sampleRoll < tailSampleRate;

/** @hime5 workers-otel.tail-sampling.tail-sample-log-entry */
export interface TailSampleLogEntry {
  readonly level: string;
  readonly message: string;
  readonly timestampMs: number;
  readonly annotations?: Readonly<Record<string, unknown>>;
}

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
  readonly statusCode: number;
  readonly durationMs: number;
  readonly hasError: boolean;
  readonly verifyMarker?: string;
  readonly traceId?: string;
  readonly timestampMs: number;
  readonly logs: readonly TailSampleLogEntry[];
  readonly spans: readonly TailSampleSpanSummary[];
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
}

const optionalRoute = (route: string | undefined): Readonly<{ route?: string }> =>
  pipe(
    Option.fromUndefinedOr(route),
    Option.match({ onNone: () => ({}), onSome: (value) => ({ route: value }) }),
  );

const optionalMethod = (method: string | undefined): Readonly<{ method?: string }> =>
  pipe(
    Option.fromUndefinedOr(method),
    Option.match({ onNone: () => ({}), onSome: (value) => ({ method: value }) }),
  );

const optionalVerifyMarker = (
  verifyMarker: string | undefined,
): Readonly<{ verifyMarker?: string }> =>
  pipe(
    Option.fromUndefinedOr(verifyMarker),
    Option.match({ onNone: () => ({}), onSome: (value) => ({ verifyMarker: value }) }),
  );

const optionalTraceId = (traceId: string | undefined): Readonly<{ traceId?: string }> =>
  pipe(
    Option.fromUndefinedOr(traceId),
    Option.match({ onNone: () => ({}), onSome: (value) => ({ traceId: value }) }),
  );

const optionalAttributes = (
  attributes: Readonly<Record<string, unknown>> | undefined,
): Readonly<{ attributes?: Readonly<Record<string, unknown>> }> =>
  pipe(
    Option.fromUndefinedOr(attributes),
    Option.match({ onNone: () => ({}), onSome: (value) => ({ attributes: value }) }),
  );

export const formatWideEvent = (input: WideEventInput): WideEvent => ({
  event: "wide_event",
  service: input.service,
  ...optionalRoute(input.route),
  ...optionalMethod(input.method),
  statusCode: input.statusCode,
  durationMs: Math.max(ZERO, input.durationMs),
  hasError: input.hasError,
  ...optionalVerifyMarker(input.verifyMarker),
  ...optionalTraceId(input.traceId),
  timestampMs: input.timestampMs,
  logs: input.logs,
  spans: input.spans,
  ...optionalAttributes(input.attributes),
});
