import { TraceRequest, logTraceRequest, spanCount, traceRequestOf } from "#/entities/span/index.ts";
import { receiver } from "#/features/receive-browser/index.ts";
import type { BrowserOptions } from "#/features/receive-browser/index.ts";

export type BrowserSpansOptions = BrowserOptions;

export const browserSpans: (
  options: BrowserSpansOptions,
) => (request: Request) => Promise<Response> = receiver({
  name: "spans",
  payload: TraceRequest,
  of: traceRequestOf,
  count: spanCount,
  record: logTraceRequest,
});
