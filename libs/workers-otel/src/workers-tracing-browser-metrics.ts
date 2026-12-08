import { MetricsRequest, logMetricsRequest, metricsRequestOf, pointCount } from "#/metric/index.ts";
import { receiver } from "#/receive-browser/index.ts";
import type { BrowserOptions } from "#/receive-browser/index.ts";

/** Settings of the browser metrics endpoint, the same as for the other browser OTLP receivers. */
export type BrowserMetricsOptions = BrowserOptions;

/**
 * Worker handler that accepts OTLP metrics from the app's own pages and writes each changed data
 * point to the logs.
 */
export const browserMetrics: (
  options: BrowserMetricsOptions,
) => (request: Request) => Promise<Response> = receiver({
  name: "metrics",
  payload: MetricsRequest,
  of: metricsRequestOf,
  count: pointCount,
  record: logMetricsRequest,
});
