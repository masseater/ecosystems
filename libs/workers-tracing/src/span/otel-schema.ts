import { Schema } from "effect";

/** @hime5 workers-tracing.otel-schema.timestamp-input */
const TimestampInput = Schema.Union([Schema.String, Schema.Finite]);

/** @hime5 workers-tracing.otel-schema.unknown-record */
export const UnknownRecord = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 workers-tracing.otel-schema.string-array */
export const StringArray = Schema.Array(Schema.String);

/** @hime5 workers-tracing.otel-schema.otel-metadata */
export const OtelMetadata = Schema.Struct({
  service: Schema.optional(Schema.String),
  traceId: Schema.optional(Schema.String),
  spanId: Schema.optional(Schema.String),
  parentSpanId: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  duration: Schema.optional(Schema.Finite),
  startTime: Schema.optional(TimestampInput),
  endTime: Schema.optional(TimestampInput),
  status: Schema.optional(Schema.Unknown),
});

/** @hime5 workers-tracing.otel-schema.workers-request */
export const WorkersRequest = Schema.Struct({
  url: Schema.optional(Schema.String),
  headers: Schema.optional(UnknownRecord),
});

/** @hime5 workers-tracing.otel-schema.workers-event */
const WorkersEvent = Schema.Struct({
  request: Schema.optional(WorkersRequest),
});

/** @hime5 workers-tracing.otel-schema.workers-meta */
export const WorkersMeta = Schema.Struct({
  scriptName: Schema.optional(Schema.String),
  wallTimeMs: Schema.optional(Schema.Finite),
  outcome: Schema.optional(Schema.String),
  event: Schema.optional(WorkersEvent),
});

/** @hime5 workers-tracing.otel-schema.shared-span-fields */
const SHARED_SPAN_FIELDS = {
  service: Schema.optional(Schema.String),
  traceId: Schema.optional(Schema.String),
  spanId: Schema.optional(Schema.String),
  parentSpanId: Schema.optional(Schema.String),
  spanName: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  startTimeUnixNano: Schema.optional(TimestampInput),
  endTimeUnixNano: Schema.optional(TimestampInput),
  startTime: Schema.optional(TimestampInput),
  endTime: Schema.optional(TimestampInput),
  duration: Schema.optional(Schema.Finite),
  durationMs: Schema.optional(Schema.Finite),
  status: Schema.optional(Schema.Unknown),
  attributes: Schema.optional(Schema.Unknown),
  verifyMarker: Schema.optional(Schema.String),
} as const;

/** @hime5 workers-tracing.otel-schema.span-fields */
export const SpanFields = Schema.Struct(SHARED_SPAN_FIELDS);

/** @hime5 workers-tracing.otel-schema.service-resource */
const ServiceResource = Schema.Struct({ name: Schema.String });

/** @hime5 workers-tracing.otel-schema.otel-source */
export const OtelSource = Schema.Struct({
  message: Schema.optional(Schema.String),
  ...SHARED_SPAN_FIELDS,
  service: Schema.optional(ServiceResource),
  annotations: Schema.optional(SpanFields),
});

/** @hime5 workers-tracing.otel-schema.otel-event */
export const OtelEvent = Schema.Struct({
  timestamp: Schema.optional(TimestampInput),
  $metadata: Schema.optional(OtelMetadata),
  $workers: Schema.optional(WorkersMeta),
  source: Schema.optional(Schema.Unknown),
  ...SHARED_SPAN_FIELDS,
});

/** @hime5 workers-tracing.otel-schema.status-object */
export const StatusObject = Schema.Struct({ code: Schema.Union([Schema.String, Schema.Finite]) });

/** @hime5 workers-tracing.otel-schema.nested-request-url */
export const NestedRequestUrl = Schema.Struct({ url: Schema.Struct({ full: Schema.String }) });

/** @hime5 workers-tracing.otel-schema.flat-request-url */
export const FlatRequestUrl = Schema.Struct({ "url.full": Schema.String });

/** @hime5 workers-tracing.otel-schema.legacy-http-url */
export const LegacyHttpUrl = Schema.Struct({ "http.url": Schema.String });

/** @hime5 workers-tracing.otel-schema.http-request-header */
const HttpRequestHeader = Schema.Struct({ header: UnknownRecord });

/** @hime5 workers-tracing.otel-schema.nested-verify-header */
export const NestedVerifyHeader = Schema.Struct({
  http: Schema.Struct({ request: HttpRequestHeader }),
});

export type ParsedEvent = typeof OtelEvent.Type;

export type ParsedSource = typeof OtelSource.Type;

export type ParsedFields = typeof SpanFields.Type;

export type ParsedMetadata = typeof OtelMetadata.Type;

export type ParsedWorkers = typeof WorkersMeta.Type;

export type ParsedWorkersRequest = typeof WorkersRequest.Type;

/** @hime5 workers-tracing.decode.received-span */
export interface ReceivedSpan {
  readonly service?: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly spanName: string;
  readonly startTimeUnixNano?: bigint;
  readonly endTimeUnixNano?: bigint;
  readonly durationMs?: number;
  readonly status?: string;
  readonly attributes?: unknown;
  readonly verifyMarker?: string;
  readonly requestUrl?: string;
}
