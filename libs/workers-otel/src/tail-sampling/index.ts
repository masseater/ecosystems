export { formatWideEvent, shouldFlushTailSample, verifyMarkerIn } from "./decision.ts";
export {
  CurrentTailSampleBuffer,
  PlatformTraceId,
  createTailSampleBuffer,
  recordTailLog,
  recordTailSpan,
  withTailSampling,
} from "./effect.ts";
