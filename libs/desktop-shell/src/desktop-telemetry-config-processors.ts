import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace";

import { endpointOf } from "#/config/index.ts";

/** Sends the app's log records in batches to the OTLP logs endpoint. */
export const logProcessors = (): BatchLogRecordProcessor[] => {
  const exporter = new OTLPLogExporter({ url: endpointOf("logs") });
  return [new BatchLogRecordProcessor({ exporter })];
};

/** Sends the app's spans in batches to the OTLP traces endpoint. */
export const spanProcessors = (): BatchSpanProcessor[] => {
  const exporter = new OTLPTraceExporter({ url: endpointOf("traces") });
  return [new BatchSpanProcessor({ exporter })];
};
