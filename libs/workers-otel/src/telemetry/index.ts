export {
  METRIC_TYPE,
  decodeLogs,
  decodeMetrics,
  decodeProfiles,
  decodeSpans,
} from "./otlp-schema.ts";
export type { METRIC_TYPES } from "./otlp-schema.ts";
export type {
  Attributes,
  InstrumentationScope,
  ProfileFrame,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedProfileSample,
  ReceivedSpan,
  ReceiverAddress,
} from "./telemetry.ts";
export type { Requests, SignalKey } from "./requests.ts";
