export {
  DEFAULT_SLOW_THRESHOLD_MS,
  DEFAULT_TAIL_SAMPLE_RATE,
  TRACE_VERIFY_HEADER,
  formatWideEvent,
  shouldFlushTailSample,
  verifyMarkerIn,
} from "./decision.ts";
export {
  CurrentTailSampleBuffer,
  PlatformTraceId,
  createTailSampleBuffer,
  recordTailLog,
  recordTailSpan,
  withTailSampling,
} from "./effect.ts";
