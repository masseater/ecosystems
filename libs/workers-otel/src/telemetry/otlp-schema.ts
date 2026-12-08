import { Array, Effect, Option, Schema, pipe } from "effect";

import type {
  Attributes,
  InstrumentationScope,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedSpan,
} from "./telemetry.ts";

/** Makes a field decode to an empty value when absent, because OTLP JSON omits default fields. */
const orEmpty = <Self extends Schema.Top>(
  schema: Self,
  empty: Self["Encoded"],
): Schema.withDecodingDefault<Self> =>
  schema.pipe(Schema.withDecodingDefault(Effect.succeed(empty)));

/** Attributes as a key-value map after normalization. */
const AttributesSchema = Schema.Record(Schema.String, Schema.Unknown);

/** Text field an OTLP message may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Resource of an OTLP batch, holding the attributes of the process that sent it. */
const ResourceSchema = orEmpty(Schema.Struct({ attributes: orEmpty(AttributesSchema, {}) }), {});

/** Instrumentation scope that recorded a group of signals: its name, version and attributes. */
const ScopeSchema = orEmpty(
  Schema.Struct({
    name: orEmpty(Schema.String, ""),
    version: OptionalString,
    attributes: Schema.optionalKey(AttributesSchema),
  }),
  {},
);

/** List left undecoded, defaulting to empty, for span events, links and metric data points. */
const UnknownArray = orEmpty(Schema.Array(Schema.Unknown), []);

/** Status of a span, with its code and optional message. */
const StatusSchema = Schema.Struct({ code: OptionalString, message: OptionalString });

/** One span received over OTLP, with ids, timing, attributes, events, links and status. */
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

/** One log record received over OTLP, with its times, severity, body, attributes and trace link. */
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

/** Data of one metric kind, holding its data points when that kind is present. */
const DataSchema = Schema.optionalKey(Schema.Struct({ dataPoints: UnknownArray }));

/** One metric received over OTLP, carrying its data under whichever metric kind it is. */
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

/** Spans recorded by one instrumentation scope. */
const ScopeSpansSchema = Schema.Struct({
  scope: ScopeSchema,
  spans: orEmpty(Schema.Array(SpanSchema), []),
});

/** Spans of one resource, grouped by scope. */
const ResourceSpansSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeSpans: orEmpty(Schema.Array(ScopeSpansSchema), []),
});

/** Body of an OTLP trace export request. */
const TraceRequestSchema = Schema.Struct({
  resourceSpans: orEmpty(Schema.Array(ResourceSpansSchema), []),
});

/** Log records written by one instrumentation scope. */
const ScopeLogsSchema = Schema.Struct({
  scope: ScopeSchema,
  logRecords: orEmpty(Schema.Array(LogRecordSchema), []),
});

/** Log records of one resource, grouped by scope. */
const ResourceLogsSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeLogs: orEmpty(Schema.Array(ScopeLogsSchema), []),
});

/** Body of an OTLP log export request. */
const LogsRequestSchema = Schema.Struct({
  resourceLogs: orEmpty(Schema.Array(ResourceLogsSchema), []),
});

/** Metrics recorded by one instrumentation scope. */
const ScopeMetricsSchema = Schema.Struct({
  scope: ScopeSchema,
  metrics: orEmpty(Schema.Array(MetricSchema), []),
});

/** Metrics of one resource, grouped by scope. */
const ResourceMetricsSchema = Schema.Struct({
  resource: ResourceSchema,
  scopeMetrics: orEmpty(Schema.Array(ScopeMetricsSchema), []),
});

/** Body of an OTLP metric export request. */
const MetricsRequestSchema = Schema.Struct({
  resourceMetrics: orEmpty(Schema.Array(ResourceMetricsSchema), []),
});

/** Resource attributes and scope copied onto every flattened signal so tests can filter by them. */
interface Context {
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
}

/**
 * OTLP metric data kinds keyed by themselves, so an encoder names the kind it writes rather than spelling it.
 * @hime5 workers-otel.otlp-schema.metric-type-by-name
 */
export const METRIC_TYPE = {
  sum: "sum",
  gauge: "gauge",
  histogram: "histogram",
  exponentialHistogram: "exponentialHistogram",
  summary: "summary",
} as const;

/**
 * OTLP metric kinds, checked in order to find which one a metric holds its data under.
 * @hime5 workers-otel.otlp-schema.metric-types
 */
export const METRIC_TYPES = [
  METRIC_TYPE.sum,
  METRIC_TYPE.gauge,
  METRIC_TYPE.histogram,
  METRIC_TYPE.exponentialHistogram,
  METRIC_TYPE.summary,
] as const;

/**
 * Flattens a metric into its kind, data points and origin, marking it unknown when no kind is
 * present.
 */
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

/** Flattens the spans of one resource, tagging each with its resource and scope. */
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

/** Flattens the log records of one resource, tagging each with its resource and scope. */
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

/** Flattens the metrics of one resource, tagging each with its resource and scope. */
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

/** Decodes a normalized trace export request into a flat list of received spans. */
export const decodeSpans = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedSpan[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(TraceRequestSchema)(normalized).pipe(
    Effect.map(({ resourceSpans }) => pipe(resourceSpans, Array.flatMap(spansOf))),
  );

/** Decodes a normalized log export request into a flat list of received log records. */
export const decodeLogs = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedLogRecord[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(LogsRequestSchema)(normalized).pipe(
    Effect.map(({ resourceLogs }) => pipe(resourceLogs, Array.flatMap(logsOf))),
  );

/** Decodes a normalized metric export request into a flat list of received metrics. */
export const decodeMetrics = (
  normalized: unknown,
): Effect.Effect<readonly ReceivedMetric[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(MetricsRequestSchema)(normalized).pipe(
    Effect.map(({ resourceMetrics }) => pipe(resourceMetrics, Array.flatMap(metricsOf))),
  );
