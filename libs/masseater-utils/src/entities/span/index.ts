export {
  TraceRequest,
  UnreadableBody,
  bodyOf,
  logTraceRequest,
  spanCount,
  traceRequestOf,
} from "./model/otlp-spans.ts";
export { markCause, markFailed, recordStatus, requestSpans, traced } from "./model/span.ts";
