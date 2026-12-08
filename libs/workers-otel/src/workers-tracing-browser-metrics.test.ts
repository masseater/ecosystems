import { browserMetrics } from "@r_masseater/workers-otel/workers-tracing/browser-metrics";
import { Array, Effect, Predicate, Schema, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/**
 * Service the receiver accepts metrics for, so metrics naming another service are dropped.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.service
 */
const SERVICE = "todo-web";

/**
 * Endpoint the browser posts its OTLP metrics to.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.url
 */
const URL_PATH = "https://app.example/_otlp/v1/metrics";

/**
 * Same-site origin the test requests come from, which the receiver allows.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.origin
 */
const ORIGIN = "https://app.example";

/**
 * Status of a metrics post the receiver took in.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.accepted
 */
const ACCEPTED = 202;

/**
 * Status of a post whose body is not OTLP JSON.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.rejected
 */
const REJECTED = 400;

/**
 * Status of a post with more data points than the receiver allows.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.too-large
 */
const TOO_LARGE = 413;

/**
 * Data point count above the receiver's limit, used to check the oversize refusal.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.many
 */
const MANY = 300;

/**
 * Counter increase a sample data point reports, expected back as the logged value.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.added
 */
const ADDED = 3;

/**
 * Observations in the sample wait histogram.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-count
 */
const WAIT_COUNT = 2;

/**
 * Total milliseconds of the sample wait histogram.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-sum
 */
const WAIT_SUM = 120;

/**
 * Longest wait in the sample histogram.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-max
 */
const WAIT_MAX = 80;

/**
 * Bucket boundary splitting the sample histogram into two buckets.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-bound
 */
const WAIT_BOUND = 50;

/**
 * OTLP aggregation temporality code for values that cover only the last interval.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.delta
 */
const DELTA = 1;

/**
 * Single item, the count of each histogram bucket and of the lines left after unchanged points are
 * dropped.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.one
 */
const ONE = 1;

/** Metrics endpoint under test, set up for the sample service. */
const receive = browserMetrics({ service: SERVICE });

/** Serializes a sample OTLP payload to the JSON text a browser would post. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Attribute list tagging a data point with a todo kind, so logged attributes can be checked. */
const kind = (name: string): readonly Readonly<Record<string, unknown>>[] => [
  { key: "todo.kind", value: { stringValue: name } },
];

/** Monotonic delta counter of added todos holding the given data points. */
const counter = (points: readonly unknown[]): Readonly<Record<string, unknown>> => ({
  name: "todo.added",
  unit: "{todo}",
  sum: { dataPoints: points, aggregationTemporality: DELTA, isMonotonic: true },
});

/** Data point of the counter that grew by the sample amount for one todo kind. */
const added = (name: string): Readonly<Record<string, unknown>> => ({
  attributes: kind(name),
  timeUnixNano: "2",
  asInt: String(ADDED),
});

/**
 * Sample delta histogram of list wait times, checked to be logged with its buckets and bounds.
 * @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-histogram
 */
const wait: Readonly<Record<string, unknown>> = {
  name: "plover.list.wait",
  unit: "ms",
  histogram: {
    dataPoints: [
      {
        attributes: [],
        timeUnixNano: "2",
        count: String(WAIT_COUNT),
        sum: WAIT_SUM,
        max: WAIT_MAX,
        bucketCounts: ["1", "1"],
        explicitBounds: [WAIT_BOUND],
      },
    ],
    aggregationTemporality: DELTA,
  },
};

/** Wraps metrics in an OTLP resource of the given service and encodes it as request text. */
const metricsText = (
  service: string,
  metrics: readonly Readonly<Record<string, unknown>>[],
): Effect.Effect<string> =>
  encodeJson({
    resourceMetrics: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: service } }] },
        scopeMetrics: [{ scope: { name: "effect" }, metrics }],
      },
    ],
  }).pipe(Effect.orDie);

/** Builds a same-origin POST to the metrics endpoint with the given body. */
const post = (body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers: { origin: ORIGIN }, body });

/** Tells whether a console line is a logged metric data point. */
const isMetricLine = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.metric";

/** Response status and logged metric lines of one post to the endpoint. */
interface Received {
  readonly status: number;
  readonly info: readonly unknown[];
}

/**
 * Posts a body to the endpoint and collects its status and the metric lines it logged, silencing
 * the console.
 */
const received = (body: string): Effect.Effect<Received> =>
  Effect.gen(function* receiveOnce() {
    const info = vi.spyOn(console, "info").mockReturnValue();
    vi.spyOn(console, "warn").mockReturnValue();
    const { status } = yield* Effect.promise(() => receive(post(body)));
    const result = {
      status,
      info: pipe(info.mock.calls, Array.flatten, Array.filter(isMetricLine)),
    };
    vi.restoreAllMocks();
    return result;
  });

test("ブラウザーの OTLP の JSON のメトリクスを受け、データポイントを 1 件ずつログに出す", () =>
  Effect.gen(function* acceptsMetrics() {
    const text = yield* metricsText(SERVICE, [counter([added("work")]), wait]);
    const result = yield* received(text);

    expect(result).toMatchObject({
      status: ACCEPTED,
      info: [
        {
          annotations: {
            service: SERVICE,
            scope: "effect",
            metricName: "todo.added",
            unit: "{todo}",
            kind: "sum",
            value: ADDED,
            attributes: { "todo.kind": "work" },
          },
        },
        {
          annotations: {
            metricName: "plover.list.wait",
            kind: "histogram",
            count: WAIT_COUNT,
            sum: WAIT_SUM,
            max: WAIT_MAX,
            bucketCounts: [ONE, ONE],
            explicitBounds: [WAIT_BOUND],
          },
        },
      ],
    });
  }).pipe(Effect.runPromise));

test("区間のあいだに増えなかったカウンターとヒストグラムはログに出さない", () =>
  Effect.gen(function* dropsUnchanged() {
    const unchanged = { attributes: kind("idle"), timeUnixNano: "2", asInt: "0" };
    const text = yield* metricsText(SERVICE, [counter([unchanged, added("work")])]);
    const result = yield* received(text);

    expect(result.info).toMatchObject([{ annotations: { attributes: { "todo.kind": "work" } } }]);
    expect(result.info).toHaveLength(ONE);
  }).pipe(Effect.runPromise));

test("ほかのサービスを名乗るメトリクスはログに出さない", () =>
  Effect.gen(function* dropsOthers() {
    const text = yield* metricsText("someone-else", [counter([added("work")])]);
    const result = yield* received(text);

    expect(result).toStrictEqual({ status: ACCEPTED, info: [] });
  }).pipe(Effect.runPromise));

test("OTLP でない本文と多すぎるデータポイントを断る", () =>
  Effect.gen(function* rejects() {
    const many = yield* metricsText(SERVICE, [
      counter(Array.makeBy(MANY, (index) => added(String(index)))),
    ]);
    const results = yield* Effect.forEach(["{", many], received, { concurrency: 1 });

    expect(
      pipe(
        results,
        Array.map(({ status }) => status),
      ),
    ).toStrictEqual([REJECTED, TOO_LARGE]);
  }).pipe(Effect.runPromise));
