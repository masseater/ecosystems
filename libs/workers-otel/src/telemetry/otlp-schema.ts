import { Array, Effect, Option, Schema, pipe } from "effect";

import type {
  Attributes,
  InstrumentationScope,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedSpan,
} from "./telemetry.ts";

const orEmpty = <Self extends Schema.Top>(
  schema: Self,
  empty: Self["Encoded"],
): Schema.withDecodingDefault<Self> =>
  schema.pipe(Schema.withDecodingDefault(Effect.succeed(empty)));

/** @hime5 workers-otel.otlp-schema.attributes-schema */
const AttributesSchema = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 workers-otel.otlp-schema.optional-string */
const OptionalString = Schema.optionalKey(Schema.String);

/** @hime5 workers-otel.otlp-schema.resource-schema */
const ResourceSchema = orEmpty(Schema.Struct({ attributes: orEmpty(AttributesSchema, {}) }), {});

/** @hime5 workers-otel.otlp-schema.scope-schema */
const ScopeSchema = orEmpty(
  Schema.Struct({
    name: orEmpty(Schema.String, ""),
    version: OptionalString,
    attributes: Schema.optionalKey(AttributesSchema),
  }),
  {},
);

/** @hime5 workers-otel.otlp-schema.unknown-array */
const UnknownArray = orEmpty(Schema.Array(Schema.Unknown), []);

/** @hime5 workers-otel.otlp-schema.status-schema */
const StatusSchema = Schema.Struct({ code: OptionalString, message: OptionalString });

/** @hime5 workers-otel.otlp-schema.span-schema */
const SpanSchema = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: OptionalString,
  name: Schema.String,
  kind: orEmpty(Schema.String, "SPAN_KIND_UNSPECIFIED"),
  startTimeUnixNano: orEmpty(Schema.String, "0"),
  endTimeUnixNano: orEmpty(Schema.String, "0"),
  attributes: orEmpty(AttributesSchema, {}),
  events: UnknownArray,
  links: UnknownArray,
  status: orEmpty(StatusSchema, {}),
});

/** @hime5 workers-otel.otlp-schema.log-record-schema */
const LogRecordSchema = Schema.Struct({
  timeUnixNano: OptionalString,
  observedTimeUnixNano: OptionalString,
  severityNumber: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.String])),
  severityText: OptionalString,
  body: Schema.optionalKey(Schema.Unknown),
  attributes: orEmpty(AttributesSchema, {}),
  traceId: OptionalString,
  spanId: OptionalString,
});

/** @hime5 workers-otel.otlp-schema.data-schema */
const DataSchema = Schema.optionalKey(Schema.Struct({ dataPoints: UnknownArray }));

/** @hime5 workers-otel.otlp-schema.metric-schema */
const MetricSchema = Schema.Struct({
  name: Schema.String,
  description: OptionalString,
  unit: OptionalString,
  sum: DataSchema,
  gauge: DataSchema,
  histogram: DataSchema,
  exponentialHistogram: DataSchema,
  summary: DataSchema,
});

/** @hime5 workers-otel.otlp-schema.scope-spans-schema */
const ScopeSpansSchema = Schema.Struct({
  scope: ScopeSchema,
  spans: orEmpty(Schema.Array(SpanSchema), []),
});

/** @hime5 workers-otel.otlp-schema.resource-spans-schema */
const ResourceSpansSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeSpans: orEmpty(Schema.Array(ScopeSpansSchema), []),
});

/** @hime5 workers-otel.otlp-schema.trace-request-schema */
const TraceRequestSchema = Schema.Struct({
  resourceSpans: orEmpty(Schema.Array(ResourceSpansSchema), []),
});

/** @hime5 workers-otel.otlp-schema.scope-logs-schema */
const ScopeLogsSchema = Schema.Struct({
  scope: ScopeSchema,
  logRecords: orEmpty(Schema.Array(LogRecordSchema), []),
});

/** @hime5 workers-otel.otlp-schema.resource-logs-schema */
const ResourceLogsSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeLogs: orEmpty(Schema.Array(ScopeLogsSchema), []),
});

/** @hime5 workers-otel.otlp-schema.logs-request-schema */
const LogsRequestSchema = Schema.Struct({
  resourceLogs: orEmpty(Schema.Array(ResourceLogsSchema), []),
});

/** @hime5 workers-otel.otlp-schema.scope-metrics-schema */
const ScopeMetricsSchema = Schema.Struct({
  scope: ScopeSchema,
  metrics: orEmpty(Schema.Array(MetricSchema), []),
});

/** @hime5 workers-otel.otlp-schema.resource-metrics-schema */
const ResourceMetricsSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeMetrics: orEmpty(Schema.Array(ScopeMetricsSchema), []),
});

/** @hime5 workers-otel.otlp-schema.metrics-request-schema */
const MetricsRequestSchema = Schema.Struct({
  resourceMetrics: orEmpty(Schema.Array(ResourceMetricsSchema), []),
});

/** @hime5 workers-otel.otlp-schema.context */
interface Context {
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}

/** @hime5 workers-otel.otlp-schema.metric-type-by-name */
export const METRIC_TYPE = {
  sum: "sum",
  gauge: "gauge",
  histogram: "histogram",
  exponentialHistogram: "exponentialHistogram",
  summary: "summary",
} as const;

/** @hime5 workers-otel.otlp-schema.metric-types */
export const METRIC_TYPES = [
  METRIC_TYPE.sum,
  METRIC_TYPE.gauge,
  METRIC_TYPE.histogram,
  METRIC_TYPE.exponentialHistogram,
  METRIC_TYPE.summary,
] as const;

const toMetric =
  (context: Context) =>
  ({
    sum,
    gauge,
    histogram,
    exponentialHistogram,
    summary,
    ...metric
  }: typeof MetricSchema.Type): ReceivedMetric => {
    const data = { sum, gauge, histogram, exponentialHistogram, summary };
    const found = pipe(
      METRIC_TYPES,
      Array.findFirst((type) =>
        pipe(
          Option.fromNullishOr(data[type]),
          Option.map(({ dataPoints }) => ({ type, dataPoints })),
        ),
      ),
    );
    return {
      ...metric,
      ...Option.getOrElse(found, () => ({ type: "unknown", dataPoints: [] })),
      ...context,
    };
  };

const spansOf = ({
  resource,
  scopeSpans,
}: typeof ResourceSpansSchema.Type): readonly ReceivedSpan[] =>
  pipe(
    scopeSpans,
    Array.flatMap(({ scope, spans }) =>
      pipe(
        spans,
        Array.map((span) => ({ ...span, resource: resource.attributes, scope })),
      ),
    ),
  );

const logsOf = ({
  resource,
  scopeLogs,
}: typeof ResourceLogsSchema.Type): readonly ReceivedLogRecord[] =>
  pipe(
    scopeLogs,
    Array.flatMap(({ scope, logRecords }) =>
      pipe(
        logRecords,
        Array.map((logRecord) => ({ ...logRecord, resource: resource.attributes, scope })),
      ),
    ),
  );

const metricsOf = ({
  resource,
  scopeMetrics,
}: typeof ResourceMetricsSchema.Type): readonly ReceivedMetric[] =>
  pipe(
    scopeMetrics,
    Array.flatMap(({ scope, metrics }) =>
      pipe(metrics, Array.map(toMetric({ resource: resource.attributes, scope }))),
    ),
  );

export const decodeSpans = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedSpan[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(TraceRequestSchema)(normalized).pipe(
    Effect.map(({ resourceSpans }) => pipe(resourceSpans, Array.flatMap(spansOf))),
  );

export const decodeLogs = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedLogRecord[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(LogsRequestSchema)(normalized).pipe(
    Effect.map(({ resourceLogs }) => pipe(resourceLogs, Array.flatMap(logsOf))),
  );

export const decodeMetrics = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedMetric[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(MetricsRequestSchema)(normalized).pipe(
    Effect.map(({ resourceMetrics }) => pipe(resourceMetrics, Array.flatMap(metricsOf))),
  );
