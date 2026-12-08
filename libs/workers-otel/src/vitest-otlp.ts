import { Array, Duration, Effect, Option, Predicate, Schedule, Schema, pipe } from "effect";
import type { Plugin } from "vite-plus";

import { SEMCONV_KEY, SEMCONV_LEVEL } from "#/semconv/index.ts";
import type { ResolvedSemconv, SemconvOptions } from "#/semconv/index.ts";
import { decodeLogs, decodeMetrics, decodeSpans } from "#/telemetry/index.ts";
import type {
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedSpan,
  ReceiverAddress,
  SignalKey,
} from "#/telemetry/index.ts";

import type { ReceiverNotRunning } from "./vitest-otlp-current-receiver.ts";
import { currentReceiver } from "./vitest-otlp-current-receiver.ts";

const taggedError = Schema.TaggedError;

export class TelemetryNotReceived extends taggedError<
  TelemetryNotReceived,
  { readonly brand: unique symbol }
>()("TelemetryNotReceived", { message: Schema.String }) {}

export type ReadError = ReceiverNotRunning | Schema.SchemaError;

export interface WaitOptions<Item> {
  readonly where?: (item: Item) => boolean;
  readonly count?: number;
  readonly timeout?: Duration.Duration;
  readonly interval?: Duration.Duration;
}

interface Signal<Item> {
  readonly label: string;
  readonly received: Effect.Effect<readonly Item[], ReadError>;
}

/** @hime5 workers-otel.vitest-otlp.default-timeout-seconds Seconds a wait polls before failing when the caller sets no timeout. */
const DEFAULT_TIMEOUT_SECONDS = 5;

/** @hime5 workers-otel.vitest-otlp.default-interval-millis Milliseconds between polls when the caller sets no interval. */
const DEFAULT_INTERVAL_MILLIS = 20;

/** @hime5 workers-otel.vitest-otlp.default-timeout Duration a wait polls before failing by default. */
const DEFAULT_TIMEOUT = Duration.seconds(DEFAULT_TIMEOUT_SECONDS);

/** @hime5 workers-otel.vitest-otlp.default-interval Pause between polls by default. */
const DEFAULT_INTERVAL = Duration.millis(DEFAULT_INTERVAL_MILLIS);

/** @hime5 workers-otel.vitest-otlp.default-count Matching items a wait expects when the caller sets no count. */
const ONE = 1;

/** @hime5 workers-otel.vitest-otlp.default-semconv Semantic conventions registry, Weaver binary and failure level used when semconv checking is turned on without settings. */
const DEFAULT_SEMCONV: ResolvedSemconv = {
  registry: "https://github.com/open-telemetry/semantic-conventions.git@v1.45.0[model]",
  weaver: "weaver",
  failOn: SEMCONV_LEVEL.violation,
};

export interface OtlpOptions {
  readonly semconv?: SemconvOptions | true;
}

const semconvConfig = (semconv: SemconvOptions | true): ResolvedSemconv => ({
  ...DEFAULT_SEMCONV,
  ...Option.getOrElse(
    Option.liftPredicate(semconv, (options) => options !== true),
    () => ({}),
  ),
});

export const otlp = (options: OtlpOptions = {}): Plugin => ({
  name: "@r_masseater/workers-otel/vitest-otlp",
  config: () => ({
    test: {
      setupFiles: ["@r_masseater/workers-otel/vitest-otlp/setup"],
      ...Option.match(Option.fromNullishOr(options.semconv), {
        onNone: () => ({}),
        onSome: (semconv) => ({
          globalSetup: ["@r_masseater/workers-otel/vitest-otlp/semconv"],
          provide: { [SEMCONV_KEY]: semconvConfig(semconv) },
        }),
      }),
    },
  }),
});

const signal = <Item>(
  label: string,
  key: SignalKey,
  decode: (normalized: unknown) => Effect.Effect<readonly Item[], Schema.SchemaError>,
): Signal<Item> => ({
  label,
  received: currentReceiver.pipe(
    Effect.flatMap((receiver) => receiver.requests),
    Effect.flatMap((requests) => pipe(requests[key], Array.map(decode), Effect.all)),
    Effect.map(Array.flatten),
  ),
});

/** @hime5 workers-otel.vitest-otlp.spans-signal Span telemetry decoded from the trace requests received. */
const spans = signal<ReceivedSpan>("spans", "traces", decodeSpans);

/** @hime5 workers-otel.vitest-otlp.logs-signal Log record telemetry decoded from the log requests received. */
const logs = signal<ReceivedLogRecord>("log records", "logs", decodeLogs);

/** @hime5 workers-otel.vitest-otlp.metrics-signal Metric telemetry decoded from the metric requests received. */
const metrics = signal<ReceivedMetric>("metrics", "metrics", decodeMetrics);

const everything = (): boolean => true;

const isNotReceived = Predicate.isTagged("TelemetryNotReceived");

const waitFor =
  <Item>({ label, received }: Signal<Item>) =>
  ({
    where = everything,
    count = ONE,
    timeout = DEFAULT_TIMEOUT,
    interval = DEFAULT_INTERVAL,
  }: WaitOptions<Item> = {}): Effect.Effect<readonly Item[], TelemetryNotReceived | ReadError> => {
    const check = (all: readonly Item[]): Effect.Effect<readonly Item[], TelemetryNotReceived> => {
      const matched = pipe(all, Array.filter(where));
      const notYet = TelemetryNotReceived.make({
        message: `Expected ${count} ${label} within ${Duration.format(timeout)}, received ${matched.length} matching of ${all.length}.`,
      });
      return Effect.succeed(matched).pipe(
        Effect.filterOrFail(
          () => matched.length >= count,
          () => notYet,
        ),
      );
    };
    const schedule = pipe(Schedule.spaced(interval), Schedule.upTo({ duration: timeout }));
    return received.pipe(Effect.flatMap(check), Effect.retry({ while: isNotReceived, schedule }));
  };

/** @hime5 workers-otel.vitest-otlp.receiver-address Endpoints of the OTLP receiver for the current test file, to point the code under test at. */
export const receiverAddress: Effect.Effect<ReceiverAddress, ReceiverNotRunning> =
  currentReceiver.pipe(Effect.map((receiver) => receiver.address));

/** @hime5 workers-otel.vitest-otlp.received-spans Every span the receiver has got so far. */
export const receivedSpans = spans.received;

/** @hime5 workers-otel.vitest-otlp.received-logs Every log record the receiver has got so far. */
export const receivedLogs = logs.received;

/** @hime5 workers-otel.vitest-otlp.received-metrics Every metric the receiver has got so far. */
export const receivedMetrics = metrics.received;

export const waitForSpans = waitFor(spans);

export const waitForLogs = waitFor(logs);

export const waitForMetrics = waitFor(metrics);

/** @hime5 workers-otel.vitest-otlp.clear-telemetry Forgets everything received so far, so a test sees only the telemetry it causes. */
export const clearTelemetry: Effect.Effect<void, ReceiverNotRunning> = currentReceiver.pipe(
  Effect.flatMap((receiver) => receiver.clear),
);

export { ReceiverNotRunning } from "./vitest-otlp-current-receiver.ts";
export type {
  Attributes,
  InstrumentationScope,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedSpan,
  ReceiverAddress,
} from "#/telemetry/index.ts";
export type { SemconvLevel, SemconvOptions } from "#/semconv/index.ts";
