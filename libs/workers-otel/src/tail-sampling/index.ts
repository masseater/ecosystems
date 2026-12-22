export {
  DEFAULT_SLOW_THRESHOLD_MS,
  DEFAULT_TAIL_SAMPLE_RATE,
  TRACE_VERIFY_HEADER,
  formatWideEvent,
  shouldFlushTailSample,
} from "./decision.ts";
export type {
  TailSampleDecisionInput,
  TailSampleLogEntry,
  TailSampleSpanSummary,
  WideEvent,
  WideEventInput,
} from "./decision.ts";
export {
  CurrentTailSampleBuffer,
  PlatformTraceId,
  createTailSampleBuffer,
  recordTailLog,
  recordTailSpan,
  withTailSampling,
} from "./effect.ts";
export type { TailSampleBuffer, TailSamplingOptions } from "./effect.ts";
