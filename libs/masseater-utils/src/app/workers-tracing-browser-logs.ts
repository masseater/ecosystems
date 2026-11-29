import { LogsRequest, logCount, logLogsRequest, logsRequestOf } from "#/entities/log/index.ts";
import { receiver } from "#/features/receive-browser/index.ts";
import type { BrowserOptions } from "#/features/receive-browser/index.ts";

export type BrowserLogsOptions = BrowserOptions;

export const browserLogs: (options: BrowserLogsOptions) => (request: Request) => Promise<Response> =
  receiver({
    name: "logs",
    payload: LogsRequest,
    of: logsRequestOf,
    count: logCount,
    record: logLogsRequest,
  });
