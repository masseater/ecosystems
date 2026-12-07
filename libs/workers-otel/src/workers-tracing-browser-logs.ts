import { LogsRequest, logCount, logLogsRequest, logsRequestOf } from "#/log/index.ts";
import { receiver } from "#/receive-browser/index.ts";
import type { BrowserOptions } from "#/receive-browser/index.ts";

/** Settings for the endpoint that receives logs sent from the browser. */
export type BrowserLogsOptions = BrowserOptions;

/**
 * Request handler that accepts OTLP logs posted by the browser and records them through the
 * Worker's own logging.
 */
export const browserLogs: (options: BrowserLogsOptions) => (request: Request) => Promise<Response> =
  receiver({
    name: "logs",
    payload: LogsRequest,
    of: logsRequestOf,
    count: logCount,
    record: logLogsRequest,
  });
