import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { NodeSDK } from "@opentelemetry/sdk-node";

/** @hime5 workers-otel.lapse-sdk.sdk */
const sdk = new NodeSDK({ serviceName: "vitest", traceExporter: new OTLPTraceExporter() });

sdk.start();

export default sdk;
