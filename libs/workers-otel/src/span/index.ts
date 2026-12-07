export {
  TraceRequest,
  UnreadableBody,
  bodyOf,
  logTraceRequest,
  spanCount,
  traceRequestOf,
} from "./otlp-spans.ts";
export { markCause, markFailed, recordStatus, requestSpans, traced } from "./span.ts";
