export { decodeLogs, decodeMetrics, decodeSpans } from "./otlp-schema.ts";
export type {
  Attributes,
  InstrumentationScope,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedSpan,
  ReceiverAddress,
} from "./telemetry.ts";
export type { Requests, SignalKey } from "./requests.ts";
