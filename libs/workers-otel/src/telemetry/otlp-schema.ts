import { Array, Effect, Number as Num, Option, Record as Rec, Schema, pipe } from "effect";

import type {
  Attributes,
  InstrumentationScope,
  ProfileFrame,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedProfileSample,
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

/** @hime5 workers-otel.otlp-schema.omitted-index */
const OMITTED_INDEX = 0;

/** @hime5 workers-otel.otlp-schema.index-schema */
const IndexSchema = orEmpty(Schema.Finite, OMITTED_INDEX);

/** @hime5 workers-otel.otlp-schema.int64-schema */
const Int64Schema = orEmpty(Schema.String, "0");

/** @hime5 workers-otel.otlp-schema.status-schema */
const StatusSchema = Schema.Struct({ code: OptionalString, message: OptionalString });

/** @hime5 workers-otel.otlp-schema.span-schema */
const SpanSchema = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: OptionalString,
  name: Schema.String,
  kind: orEmpty(Schema.String, "SPAN_KIND_UNSPECIFIED"),
  startTimeUnixNano: Int64Schema,
  endTimeUnixNano: Int64Schema,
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

/** @hime5 workers-otel.otlp-schema.dictionary-value-schema */
const DictionaryValueSchema = Schema.Struct({
  stringValue: OptionalString,
  stringValueStrindex: Schema.optionalKey(Schema.Finite),
});

/** @hime5 workers-otel.otlp-schema.dictionary-attribute-schema */
const DictionaryAttributeSchema = Schema.Struct({
  key: OptionalString,
  keyStrindex: IndexSchema,
  value: orEmpty(DictionaryValueSchema, {}),
});

/** @hime5 workers-otel.otlp-schema.dictionary-resource-schema */
const DictionaryResourceSchema = Schema.Struct({
  attributes: orEmpty(Schema.Array(DictionaryAttributeSchema), []),
});

/** @hime5 workers-otel.otlp-schema.value-type-schema */
const ValueTypeSchema = orEmpty(
  Schema.Struct({ typeStrindex: IndexSchema, unitStrindex: IndexSchema }),
  {},
);

/** @hime5 workers-otel.otlp-schema.sample-schema */
const SampleSchema = Schema.Struct({
  stackIndex: IndexSchema,
  linkIndex: IndexSchema,
  values: orEmpty(Schema.Array(Schema.String), []),
});

/** @hime5 workers-otel.otlp-schema.profile-schema */
const ProfileSchema = Schema.Struct({
  sampleType: ValueTypeSchema,
  samples: orEmpty(Schema.Array(SampleSchema), []),
});

/** @hime5 workers-otel.otlp-schema.scope-profiles-schema */
const ScopeProfilesSchema = Schema.Struct({
  scope: ScopeSchema,
  profiles: orEmpty(Schema.Array(ProfileSchema), []),
});

/** @hime5 workers-otel.otlp-schema.resource-profiles-schema */
const ResourceProfilesSchema = Schema.Struct({
  resource: orEmpty(DictionaryResourceSchema, {}),
  scopeProfiles: orEmpty(Schema.Array(ScopeProfilesSchema), []),
});

/** @hime5 workers-otel.otlp-schema.line-schema */
const LineSchema = Schema.Struct({ functionIndex: IndexSchema, line: Int64Schema });

/** @hime5 workers-otel.otlp-schema.function-schema */
const FunctionSchema = Schema.Struct({
  nameStrindex: IndexSchema,
  filenameStrindex: IndexSchema,
  startLine: Int64Schema,
});

/** @hime5 workers-otel.otlp-schema.location-schema */
const LocationSchema = Schema.Struct({ lines: orEmpty(Schema.Array(LineSchema), []) });

/** @hime5 workers-otel.otlp-schema.stack-schema */
const StackSchema = Schema.Struct({ locationIndices: orEmpty(Schema.Array(Schema.Finite), []) });

/** @hime5 workers-otel.otlp-schema.link-schema */
const LinkSchema = Schema.Struct({ traceId: OptionalString, spanId: OptionalString });

/** @hime5 workers-otel.otlp-schema.dictionary-schema */
const DictionarySchema = Schema.Struct({
  stringTable: orEmpty(Schema.Array(Schema.String), []),
  functionTable: orEmpty(Schema.Array(FunctionSchema), []),
  locationTable: orEmpty(Schema.Array(LocationSchema), []),
  stackTable: orEmpty(Schema.Array(StackSchema), []),
  linkTable: orEmpty(Schema.Array(LinkSchema), []),
});

/** @hime5 workers-otel.otlp-schema.profiles-request-schema */
const ProfilesRequestSchema = Schema.Struct({
  resourceProfiles: orEmpty(Schema.Array(ResourceProfilesSchema), []),
  dictionary: orEmpty(DictionarySchema, {}),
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

type ProfileDictionary = typeof DictionarySchema.Type;

/** @hime5 workers-otel.otlp-schema.sample-context */
interface SampleContext {
  readonly dictionary: ProfileDictionary;
  readonly resource: Attributes;
  readonly scope: InstrumentationScope;
  readonly sampleType: typeof ValueTypeSchema.Type;
}

const textAt =
  (strings: readonly string[]) =>
  (index: number): string =>
    Option.getOrElse(Array.get(strings, index), () => "");

const attributeOf =
  (strings: readonly string[]) =>
  ({
    key,
    keyStrindex,
    value,
  }: typeof DictionaryAttributeSchema.Type): Option.Option<readonly [string, string]> =>
    pipe(
      Option.fromUndefinedOr(value.stringValue),
      Option.orElse(() =>
        pipe(
          Option.fromUndefinedOr(value.stringValueStrindex),
          Option.flatMap((index) => Array.get(strings, index)),
        ),
      ),
      Option.map((text) => [key ?? textAt(strings)(keyStrindex), text] as const),
    );

const resourceOf = (
  strings: readonly string[],
  attributes: readonly (typeof DictionaryAttributeSchema.Type)[],
): Attributes => pipe(attributes, Array.map(attributeOf(strings)), Array.getSomes, Rec.fromEntries);

const frameOf =
  ({ functionTable, stringTable }: ProfileDictionary) =>
  (line: typeof LineSchema.Type): Option.Option<ProfileFrame> =>
    pipe(
      Array.get(functionTable, line.functionIndex),
      Option.map((entry) => ({
        name: textAt(stringTable)(entry.nameStrindex),
        file: textAt(stringTable)(entry.filenameStrindex),
        line: Number(line.line),
        startLine: Number(entry.startLine),
      })),
    );

const linesAt =
  ({ locationTable }: ProfileDictionary) =>
  (locationIndex: number): readonly (typeof LineSchema.Type)[] =>
    pipe(
      Array.get(locationTable, locationIndex),
      Option.map((location) => location.lines),
      Option.getOrElse((): readonly (typeof LineSchema.Type)[] => []),
    );

const framesAt =
  (dictionary: ProfileDictionary) =>
  (stackIndex: number): readonly ProfileFrame[] =>
    pipe(
      Array.get(dictionary.stackTable, stackIndex),
      Option.map((stack) => stack.locationIndices),
      Option.getOrElse((): readonly number[] => []),
      Array.flatMap(linesAt(dictionary)),
      Array.map(frameOf(dictionary)),
      Array.getSomes,
    );

const sampleOf =
  ({ dictionary, resource, scope, sampleType }: SampleContext) =>
  (sample: typeof SampleSchema.Type): ReceivedProfileSample => ({
    type: textAt(dictionary.stringTable)(sampleType.typeStrindex),
    unit: textAt(dictionary.stringTable)(sampleType.unitStrindex),
    value: Num.sumAll(pipe(sample.values, Array.map(Number))),
    ...Option.getOrElse(Array.get(dictionary.linkTable, sample.linkIndex), () => ({})),
    frames: framesAt(dictionary)(sample.stackIndex),
    resource,
    scope,
  });

const samplesOf =
  (dictionary: ProfileDictionary) =>
  ({
    resource,
    scopeProfiles,
  }: typeof ResourceProfilesSchema.Type): readonly ReceivedProfileSample[] => {
    const attributes = resourceOf(dictionary.stringTable, resource.attributes);
    return pipe(
      scopeProfiles,
      Array.flatMap(({ scope, profiles }) =>
        pipe(
          profiles,
          Array.flatMap(({ sampleType, samples }) =>
            pipe(
              samples,
              Array.map(sampleOf({ dictionary, resource: attributes, scope, sampleType })),
            ),
          ),
        ),
      ),
    );
  };

export const decodeProfiles = (
  json: unknown,
): Effect.Effect<readonly ReceivedProfileSample[], Schema.SchemaError> =>
  Schema.decodeUnknownEffect(ProfilesRequestSchema)(json).pipe(
    Effect.map(({ resourceProfiles, dictionary }) =>
      pipe(resourceProfiles, Array.flatMap(samplesOf(dictionary))),
    ),
  );
