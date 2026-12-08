import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { Attributes, Resource, Scope, UnixNano, flatten, scopeNameOf, serviceOf } from "#/otlp.ts";
import { METRIC_TYPE } from "#/telemetry/otlp-schema.ts";
import type { METRIC_TYPES } from "#/telemetry/otlp-schema.ts";

/** 64-bit integer as OTLP JSON sends it, either as a decimal string or as a number. */
const Int64 = Schema.Union([Schema.String, Schema.Finite]);

/** One reading of a sum or gauge, carrying a floating or integer value. */
const NumberPoint = Schema.Struct({
  attributes: Attributes,
  startTimeUnixNano: Schema.optional(UnixNano),
  timeUnixNano: Schema.optional(UnixNano),
  asDouble: Schema.optional(Schema.Finite),
  asInt: Schema.optional(Int64),
});

/** One reading of a histogram with its count, sum, extremes and bucket counts. */
const HistogramPoint = Schema.Struct({
  attributes: Attributes,
  startTimeUnixNano: Schema.optional(UnixNano),
  timeUnixNano: Schema.optional(UnixNano),
  count: Schema.optional(Int64),
  sum: Schema.optional(Schema.Finite),
  min: Schema.optional(Schema.Finite),
  max: Schema.optional(Schema.Finite),
  bucketCounts: Int64.pipe(Schema.Array, Schema.optional),
  explicitBounds: Schema.Finite.pipe(Schema.Array, Schema.optional),
});

/** One reading of a summary metric with its count and sum. */
const SummaryPoint = Schema.Struct({
  attributes: Attributes,
  startTimeUnixNano: Schema.optional(UnixNano),
  timeUnixNano: Schema.optional(UnixNano),
  count: Schema.optional(Int64),
  sum: Schema.optional(Schema.Finite),
});

/** Readings of a sum or gauge metric. */
const NumberPoints = Schema.Struct({ dataPoints: Schema.Array(NumberPoint) });

/** Readings of a histogram metric. */
const HistogramPoints = Schema.Struct({ dataPoints: Schema.Array(HistogramPoint) });

/** Readings of a summary metric. */
const SummaryPoints = Schema.Struct({ dataPoints: Schema.Array(SummaryPoint) });

/** One named instrument and its readings, under whichever kind it records. */
const Metric = Schema.Struct({
  name: Schema.String,
  unit: Schema.optional(Schema.String),
  sum: Schema.optional(NumberPoints),
  gauge: Schema.optional(NumberPoints),
  histogram: Schema.optional(HistogramPoints),
  summary: Schema.optional(SummaryPoints),
});

/** Metrics recorded by one instrumentation library. */
const ScopeMetrics = Schema.Struct({
  scope: Schema.optional(Scope),
  metrics: Schema.Array(Metric),
});

/** Metrics a single service sent, grouped by the library that recorded them. */
const ResourceMetrics = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeMetrics: Schema.Array(ScopeMetrics),
});

/** Decodes the OTLP JSON body a browser posts with its metrics. */
export const MetricsRequest = Schema.Struct({ resourceMetrics: Schema.Array(ResourceMetrics) });

/** Log annotations describing one reading. */
type Fields = Readonly<Record<string, unknown>>;

/** Instrument kinds OTLP metrics can arrive as. */
type Kind = Exclude<(typeof METRIC_TYPES)[number], "exponentialHistogram">;

/** One metric together with the service and library that reported it. */
type Context = Readonly<{
  service: unknown;
  scope: string | undefined;
  metric: typeof Metric.Type;
}>;

/** Converts an OTLP integer to a number when present. */
const numberOf = (value: typeof Int64.Type | undefined): number | undefined =>
  pipe(Option.fromUndefinedOr(value), Option.map(Number), Option.getOrUndefined);

/** Reading timestamps and flattened attributes, common to every kind. */
const timesOf = ({
  attributes,
  startTimeUnixNano,
  timeUnixNano,
}: typeof SummaryPoint.Type): Fields => ({
  startTimeUnixNano,
  timeUnixNano,
  attributes: flatten(attributes),
});

/** Log annotations of a sum or gauge reading with its value. */
const numberFields = (point: typeof NumberPoint.Type): Fields => ({
  ...timesOf(point),
  value: point.asDouble ?? numberOf(point.asInt),
});

/** Log annotations of a histogram reading with its buckets turned into numbers. */
const histogramFields = (point: typeof HistogramPoint.Type): Fields => ({
  ...timesOf(point),
  count: numberOf(point.count),
  sum: point.sum,
  min: point.min,
  max: point.max,
  bucketCounts: pipe(
    Option.fromUndefinedOr(point.bucketCounts),
    Option.map(Arr.map(Number)),
    Option.getOrUndefined,
  ),
  explicitBounds: point.explicitBounds,
});

/** Log annotations of a summary reading. */
const summaryFields = (point: typeof SummaryPoint.Type): Fields => ({
  ...timesOf(point),
  count: numberOf(point.count),
  sum: point.sum,
});

/**
 * Turns the readings of one kind into annotated entries, or none when the metric lacks that kind.
 */
const fieldsOf = <Point>(
  kind: Kind,
  points: Readonly<{ dataPoints: readonly Point[] }> | undefined,
  fields: (point: Point) => Fields,
): readonly Readonly<{ kind: Kind; fields: Fields }>[] =>
  pipe(
    Option.fromUndefinedOr(points),
    Option.map(({ dataPoints }) =>
      pipe(
        dataPoints,
        Arr.map((point) => ({ kind, fields: fields(point) })),
      ),
    ),
    Option.getOrElse(() => []),
  );

/**
 * Value of a reading that did not change during the interval, which is left out of the logs.
 * @hime5 workers-otel.otlp-metrics.unchanged-value
 */
const NOTHING = 0;

/**
 * Keeps gauges and any reading whose value or count moved, so idle counters do not fill the logs.
 */
const isChange = ({ kind, fields }: Readonly<{ kind: Kind; fields: Fields }>): boolean =>
  kind === "gauge" || (fields["value"] ?? fields["count"]) !== NOTHING;

/** Gives every changed reading of a metric across all its kinds. */
const pointsOf = ({
  sum,
  gauge,
  histogram,
  summary,
}: typeof Metric.Type): ReturnType<typeof fieldsOf> =>
  Arr.filter(
    [
      ...fieldsOf(METRIC_TYPE.sum, sum, numberFields),
      ...fieldsOf(METRIC_TYPE.gauge, gauge, numberFields),
      ...fieldsOf(METRIC_TYPE.histogram, histogram, histogramFields),
      ...fieldsOf(METRIC_TYPE.summary, summary, summaryFields),
    ],
    isChange,
  );

/** Lists every metric of a service with its service name and library. */
const contextsOf = (resourceMetrics: typeof ResourceMetrics.Type): readonly Context[] =>
  pipe(
    resourceMetrics.scopeMetrics,
    Arr.flatMap(({ scope, metrics }) =>
      pipe(
        metrics,
        Arr.map((metric) => ({
          service: serviceOf(resourceMetrics.resource),
          scope: scopeNameOf(scope),
          metric,
        })),
      ),
    ),
  );

/** Writes one log line per changed reading of a metric. */
const logMetric = ({ service, scope, metric }: Context): Effect.Effect<void> =>
  Effect.forEach(
    pointsOf(metric),
    ({ kind, fields }) =>
      Effect.logInfo("otlp.metric").pipe(
        Effect.annotateLogs({
          ...fields,
          service,
          scope,
          metricName: metric.name,
          unit: metric.unit,
          kind,
        }),
      ),
    { concurrency: 1, discard: true },
  );

/** Writes every changed reading in a posted body to the logs, one line each. */
export const logMetricsRequest = ({
  resourceMetrics,
}: typeof MetricsRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceMetrics, Arr.flatMap(contextsOf)), logMetric, {
    concurrency: 1,
    discard: true,
  });

/** Keeps only the metrics that name the expected service, dropping those claiming another. */
export const metricsRequestOf =
  (service: string) =>
  ({ resourceMetrics }: typeof MetricsRequest.Type): typeof MetricsRequest.Type => ({
    resourceMetrics: pipe(
      resourceMetrics,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

/** Counts the readings a body would log, so oversized posts can be refused. */
export const pointCount = ({ resourceMetrics }: typeof MetricsRequest.Type): number =>
  pipe(
    resourceMetrics,
    Arr.flatMap(({ scopeMetrics }) => scopeMetrics),
    Arr.flatMap(({ metrics }) => metrics),
    Arr.flatMap(pointsOf),
    Arr.length,
  );
