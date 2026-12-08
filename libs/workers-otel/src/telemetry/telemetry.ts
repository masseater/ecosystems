/**
 * Endpoints of the test collector that code under test exports telemetry to, over HTTP and gRPC.
 */
export interface ReceiverAddress {
  readonly httpEndpoint: string;
  readonly grpcEndpoint: string;
}

/** Key-value data attached to a signal, resource or scope. */
export type Attributes = Readonly<Record<string, unknown>>;

/** Library or module that recorded a signal, with its version and attributes. */
export interface InstrumentationScope {
  readonly name: string;
  readonly version?: string;
  readonly attributes?: Attributes;
}

/** A span the test collector received, with the resource and scope that produced it. */
export interface ReceivedSpan {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly kind: string;
  readonly startTimeUnixNano: string;
  readonly endTimeUnixNano: string;
  readonly attributes: Attributes;
  readonly events: readonly unknown[];
  readonly links: readonly unknown[];
  readonly status: { readonly code?: string; readonly message?: string };
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}

/** A log record the test collector received, with the resource and scope that produced it. */
export interface ReceivedLogRecord {
  readonly timeUnixNano?: string;
  readonly observedTimeUnixNano?: string;
  readonly severityNumber?: number | string;
  readonly severityText?: string;
  readonly body?: unknown;
  readonly attributes: Attributes;
  readonly traceId?: string;
  readonly spanId?: string;
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}

/** A metric the test collector received, with its kind, data points and origin. */
export interface ReceivedMetric {
  readonly name: string;
  readonly description?: string;
  readonly unit?: string;
  readonly type: string;
  readonly dataPoints: readonly unknown[];
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}
