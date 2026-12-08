import { browserMetrics } from "@r_masseater/workers-otel/workers-tracing/browser-metrics";
import { Array, Effect, Predicate, Schema, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.service Service the receiver accepts metrics for, so metrics naming another service are dropped. */
const SERVICE = "todo-web";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.url Endpoint the browser posts its OTLP metrics to. */
const URL_PATH = "https://app.example/_otlp/v1/metrics";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.origin Same-site origin the test requests come from, which the receiver allows. */
const ORIGIN = "https://app.example";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.accepted Status of a metrics post the receiver took in. */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.rejected Status of a post whose body is not OTLP JSON. */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.too-large Status of a post with more data points than the receiver allows. */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.many Data point count above the receiver's limit, used to check the oversize refusal. */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.added Counter increase a sample data point reports, expected back as the logged value. */
const ADDED = 3;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-count Observations in the sample wait histogram. */
const WAIT_COUNT = 2;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-sum Total milliseconds of the sample wait histogram. */
const WAIT_SUM = 120;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-max Longest wait in the sample histogram. */
const WAIT_MAX = 80;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-bound Bucket boundary splitting the sample histogram into two buckets. */
const WAIT_BOUND = 50;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.delta OTLP aggregation temporality code for values that cover only the last interval. */
const DELTA = 1;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.one Single item, the count of each histogram bucket and of the lines left after unchanged points are dropped. */
const ONE = 1;

const receive = browserMetrics({ service: SERVICE });

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const kind = (name: string): readonly Readonly<Record<string, unknown>>[] => [
  { key: "todo.kind", value: { stringValue: name } },
];

const counter = (points: readonly unknown[]): Readonly<Record<string, unknown>> => ({
  name: "todo.added",
  unit: "{todo}",
  sum: { dataPoints: points, aggregationTemporality: DELTA, isMonotonic: true },
});

const added = (name: string): Readonly<Record<string, unknown>> => ({
  attributes: kind(name),
  timeUnixNano: "2",
  asInt: String(ADDED),
});

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.wait-histogram Sample delta histogram of list wait times, checked to be logged with its buckets and bounds. */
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

const post = (body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers: { origin: ORIGIN }, body });

const isMetricLine = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.metric";

interface Received {
  readonly status: number;
  readonly info: readonly unknown[];
}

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
