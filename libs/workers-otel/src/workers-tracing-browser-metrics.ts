import { MetricsRequest, logMetricsRequest, metricsRequestOf, pointCount } from "#/metric/index.ts";
import { receiver } from "#/receive-browser/index.ts";
import type { BrowserOptions } from "#/receive-browser/index.ts";

export type BrowserMetricsOptions = BrowserOptions;

export const browserMetrics: (
  options: BrowserMetricsOptions,
) => (request: Request) => Promise<Response> = receiver({
  name: "metrics",
  payload: MetricsRequest,
  of: metricsRequestOf,
  count: pointCount,
  record: logMetricsRequest,
});
