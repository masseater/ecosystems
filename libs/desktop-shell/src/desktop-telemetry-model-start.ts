import { startBrowserSdk } from "@opentelemetry/browser-sdk";

import { instrumentations } from "#/desktop-telemetry-config-instrumentations.ts";
import { logProcessors, spanProcessors } from "#/desktop-telemetry-config-processors.ts";

/** Running browser OpenTelemetry SDK of the app's screen. */
export type ScreenTelemetry = ReturnType<typeof startBrowserSdk>;

/**
 * Starts tracing and logging of the app's screen under a service name, with the shared processors
 * and instrumentations.
 */
export const startScreenTelemetry = (serviceName: string): ScreenTelemetry =>
  startBrowserSdk({
    serviceName,
    logs: { processors: logProcessors() },
    traces: { processors: spanProcessors() },
    instrumentations: instrumentations(),
  });
