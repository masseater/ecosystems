/** @hime5 workers-otel.analytics-engine.max-analytics-blobs */
export const MAX_ANALYTICS_BLOBS = 20;

/** @hime5 workers-otel.analytics-engine.max-analytics-doubles */
export const MAX_ANALYTICS_DOUBLES = 20;

/** @hime5 workers-otel.analytics-engine.max-analytics-indexes */
export const MAX_ANALYTICS_INDEXES = 1;

/** @hime5 workers-otel.analytics-engine.max-index-bytes */
export const MAX_INDEX_BYTES = 96;

/** @hime5 workers-otel.analytics-engine.zero */
const ZERO = 0;

/** @hime5 workers-otel.analytics-engine.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.analytics-engine.decoder */
const decoder = new TextDecoder("utf-8", { fatal: false });

/** @hime5 workers-otel.analytics-engine.request-metric-input */
export interface RequestMetricInput {
  readonly route: string;
  readonly status: number;
  readonly durationMs: number;
  readonly cacheStatus: string;
  readonly botCategory: string;
  readonly service: string;
}

/** @hime5 workers-otel.analytics-engine.analytics-engine-data-point */
export interface AnalyticsEngineDataPoint {
  readonly blobs: readonly string[];
  readonly doubles: readonly number[];
  readonly indexes: readonly string[];
}

/** @hime5 workers-otel.analytics-engine.analytics-engine-dataset-like */
export interface AnalyticsEngineDatasetLike {
  readonly writeDataPoint: (point: AnalyticsEngineDataPoint) => void;
}

const finiteOrZero = (value: number): number => {
  if (Number.isFinite(value)) {
    return value;
  }
  return ZERO;
};

const truncateUtf8 = (value: string, maxBytes: number): string => {
  const encoded = encoder.encode(value);
  if (encoded.byteLength <= maxBytes) {
    return value;
  }
  return decoder.decode(encoded.subarray(ZERO, maxBytes));
};

export const toAnalyticsDataPoint = ({
  route,
  status,
  durationMs,
  cacheStatus,
  botCategory,
  service,
}: RequestMetricInput): AnalyticsEngineDataPoint => ({
  blobs: [service, route, cacheStatus, botCategory].slice(ZERO, MAX_ANALYTICS_BLOBS),
  doubles: [finiteOrZero(status), Math.max(ZERO, finiteOrZero(durationMs))].slice(
    ZERO,
    MAX_ANALYTICS_DOUBLES,
  ),
  indexes: [truncateUtf8(service, MAX_INDEX_BYTES)].slice(ZERO, MAX_ANALYTICS_INDEXES),
});

export const writeRequestMetric = (
  dataset: AnalyticsEngineDatasetLike,
  metric: RequestMetricInput,
): AnalyticsEngineDataPoint => {
  const point = toAnalyticsDataPoint(metric);
  dataset.writeDataPoint(point);
  return point;
};
