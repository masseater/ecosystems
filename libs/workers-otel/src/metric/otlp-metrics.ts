import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { Attributes, Resource, Scope, UnixNano, flatten, scopeNameOf, serviceOf } from "#/otlp.ts";
import { METRIC_TYPE } from "#/telemetry/index.ts";
import type { METRIC_TYPES } from "#/telemetry/index.ts";

/** @hime5 workers-otel.otlp-metrics.int64 */
const Int64 = Schema.Union([Schema.String, Schema.Finite]);

/** @hime5 workers-otel.otlp-metrics.number-point */
const NumberPoint = Schema.Struct({
  attributes: Attributes,
  startTimeUnixNano: Schema.optional(UnixNano),
  timeUnixNano: Schema.optional(UnixNano),
  asDouble: Schema.optional(Schema.Finite),
  asInt: Schema.optional(Int64),
});

/** @hime5 workers-otel.otlp-metrics.histogram-point */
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

/** @hime5 workers-otel.otlp-metrics.summary-point */
const SummaryPoint = Schema.Struct({
  attributes: Attributes,
  startTimeUnixNano: Schema.optional(UnixNano),
  timeUnixNano: Schema.optional(UnixNano),
  count: Schema.optional(Int64),
  sum: Schema.optional(Schema.Finite),
});

/** @hime5 workers-otel.otlp-metrics.number-points */
const NumberPoints = Schema.Struct({ dataPoints: Schema.Array(NumberPoint) });

/** @hime5 workers-otel.otlp-metrics.sum-points */
const SumPoints = Schema.Struct({
  isMonotonic: Schema.optional(Schema.Boolean),
  dataPoints: Schema.Array(NumberPoint),
});

/** @hime5 workers-otel.otlp-metrics.histogram-points */
const HistogramPoints = Schema.Struct({ dataPoints: Schema.Array(HistogramPoint) });

/** @hime5 workers-otel.otlp-metrics.summary-points */
const SummaryPoints = Schema.Struct({ dataPoints: Schema.Array(SummaryPoint) });

/** @hime5 workers-otel.otlp-metrics.metric */
const Metric = Schema.Struct({
  name: Schema.String,
  unit: Schema.optional(Schema.String),
  sum: Schema.optional(SumPoints),
  gauge: Schema.optional(NumberPoints),
  histogram: Schema.optional(HistogramPoints),
  summary: Schema.optional(SummaryPoints),
});

/** @hime5 workers-otel.otlp-metrics.scope-metrics */
const ScopeMetrics = Schema.Struct({
  scope: Schema.optional(Scope),
  metrics: Schema.Array(Metric),
});

/** @hime5 workers-otel.otlp-metrics.resource-metrics */
const ResourceMetrics = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeMetrics: Schema.Array(ScopeMetrics),
});

/** @hime5 workers-otel.otlp-metrics.metrics-request */
export const MetricsRequest = Schema.Struct({ resourceMetrics: Schema.Array(ResourceMetrics) });

/** @hime5 workers-otel.otlp-metrics.fields */
type Fields = Readonly<Record<string, unknown>>;

type Kind = Exclude<(typeof METRIC_TYPES)[number], "exponentialHistogram">;

/** @hime5 workers-otel.otlp-metrics.context */
type Context = Readonly<{
  service: unknown;
  scope: string | undefined;
  metric: typeof Metric.Type;
}>;

const numberOf = (value: typeof Int64.Type | undefined): number | undefined =>
  pipe(Option.fromUndefinedOr(value), Option.map(Number), Option.getOrUndefined);

const timesOf = ({
  attributes,
  startTimeUnixNano,
  timeUnixNano,
}: typeof SummaryPoint.Type): Fields => ({
  startTimeUnixNano,
  timeUnixNano,
  attributes: flatten(attributes),
});

const numberFields = (point: typeof NumberPoint.Type): Fields => ({
  ...timesOf(point),
  value: point.asDouble ?? numberOf(point.asInt),
});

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

const summaryFields = (point: typeof SummaryPoint.Type): Fields => ({
  ...timesOf(point),
  count: numberOf(point.count),
  sum: point.sum,
});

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

/** @hime5 workers-otel.otlp-metrics.unchanged-value */
const NOTHING = 0;

const isMonotonicSum = ({ sum }: typeof Metric.Type): boolean =>
  pipe(
    Option.fromUndefinedOr(sum),
    Option.exists(({ isMonotonic }) => isMonotonic === true),
  );

const isLevel = (kind: Kind, metric: typeof Metric.Type): boolean =>
  kind === METRIC_TYPE.gauge || (kind === METRIC_TYPE.sum && !isMonotonicSum(metric));

const isWorthLogging =
  (metric: typeof Metric.Type) =>
  ({ kind, fields }: Readonly<{ kind: Kind; fields: Fields }>): boolean =>
    isLevel(kind, metric) || (fields["value"] ?? fields["count"]) !== NOTHING;

const pointsOf = (metric: typeof Metric.Type): ReturnType<typeof fieldsOf> =>
  pipe(
    [
      ...fieldsOf(METRIC_TYPE.sum, metric.sum, numberFields),
      ...fieldsOf(METRIC_TYPE.gauge, metric.gauge, numberFields),
      ...fieldsOf(METRIC_TYPE.histogram, metric.histogram, histogramFields),
      ...fieldsOf(METRIC_TYPE.summary, metric.summary, summaryFields),
    ],
    Arr.filter(isWorthLogging(metric)),
  );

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

export const logMetricsRequest = ({
  resourceMetrics,
}: typeof MetricsRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceMetrics, Arr.flatMap(contextsOf)), logMetric, {
    concurrency: 1,
    discard: true,
  });

export const metricsRequestOf =
  (service: string) =>
  ({ resourceMetrics }: typeof MetricsRequest.Type): typeof MetricsRequest.Type => ({
    resourceMetrics: pipe(
      resourceMetrics,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

export const pointCount = ({ resourceMetrics }: typeof MetricsRequest.Type): number =>
  pipe(
    resourceMetrics,
    Arr.flatMap(({ scopeMetrics }) => scopeMetrics),
    Arr.flatMap(({ metrics }) => metrics),
    Arr.flatMap(pointsOf),
    Arr.length,
  );
