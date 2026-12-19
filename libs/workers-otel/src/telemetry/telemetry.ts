/** @hime5 workers-otel.telemetry.receiver-address */
export interface ReceiverAddress {
  readonly httpEndpoint: string;
  readonly grpcEndpoint: string;
}

/** @hime5 workers-otel.telemetry.attributes */
export type Attributes = Readonly<Record<string, unknown>>;

/** @hime5 workers-otel.telemetry.instrumentation-scope */
export interface InstrumentationScope {
  readonly name: string;
  readonly version?: string;
  readonly attributes?: Attributes;
}

/** @hime5 workers-otel.telemetry.received-span */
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

/** @hime5 workers-otel.telemetry.received-log-record */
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

/** @hime5 workers-otel.telemetry.received-metric */
export interface ReceivedMetric {
  readonly name: string;
  readonly description?: string;
  readonly unit?: string;
  readonly type: string;
  readonly dataPoints: readonly unknown[];
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}

/** @hime5 workers-otel.telemetry.profile-frame */
export interface ProfileFrame {
  readonly name: string;
  readonly file: string;
  readonly line: number;
  readonly startLine: number;
}

/** @hime5 workers-otel.telemetry.received-profile-sample */
export interface ReceivedProfileSample {
  readonly type: string;
  readonly unit: string;
  readonly value: number;
  readonly traceId?: string;
  readonly spanId?: string;
  readonly frames: readonly ProfileFrame[];
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}
