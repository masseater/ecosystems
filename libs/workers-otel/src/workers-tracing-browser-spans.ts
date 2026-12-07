import { receiver } from "#/receive-browser/index.ts";
import type { BrowserOptions } from "#/receive-browser/index.ts";
import { TraceRequest, logTraceRequest, spanCount, traceRequestOf } from "#/span/index.ts";

/** Settings of the endpoint that receives spans sent from browsers. */
export type BrowserSpansOptions = BrowserOptions;

/** Request handler that accepts OTLP spans posted by browsers and logs them from the Worker. */
export const browserSpans: (
  options: BrowserSpansOptions,
) => (request: Request) => Promise<Response> = receiver({
  name: "spans",
  payload: TraceRequest,
  of: traceRequestOf,
  count: spanCount,
  record: logTraceRequest,
});
