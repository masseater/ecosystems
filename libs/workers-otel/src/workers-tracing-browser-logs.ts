import { LogsRequest, logCount, logLogsRequest, logsRequestOf } from "#/log/index.ts";
import { receiver } from "#/receive-browser/index.ts";
import type { BrowserOptions } from "#/receive-browser/index.ts";

/** @hime5 workers-otel.workers-tracing-browser-logs.browser-logs-options */
export type BrowserLogsOptions = BrowserOptions;

export const browserLogs: (options: BrowserLogsOptions) => (request: Request) => Promise<Response> =
  receiver({
    name: "logs",
    payload: LogsRequest,
    of: logsRequestOf,
    count: logCount,
    record: logLogsRequest,
  });
