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

/** Local alias of the Schema tagged error constructor used to declare the wait failure. */
const taggedError = Schema.TaggedError;

export class TelemetryNotReceived extends taggedError<
  TelemetryNotReceived,
  { readonly brand: unique symbol }
>()("TelemetryNotReceived", { message: Schema.String }) {}

/**
 * Failures from reading received telemetry: no receiver running or a payload that does not decode.
 */
export type ReadError = ReceiverNotRunning | Schema.SchemaError;

/**
 * How long and how often to poll, and how many matching items must arrive before a wait succeeds.
 */
export interface WaitOptions<Item> {
  readonly where?: (item: Item) => boolean;
  readonly count?: number;
  readonly timeout?: Duration.Duration;
  readonly interval?: Duration.Duration;
}

/** One kind of telemetry with a readable label and an effect reading everything received of it. */
interface Signal<Item> {
  readonly label: string;
  readonly received: Effect.Effect<readonly Item[], ReadError>;
}

/**
 * Seconds a wait polls before failing when the caller sets no timeout.
 * @hime5 workers-otel.vitest-otlp.default-timeout-seconds
 */
const DEFAULT_TIMEOUT_SECONDS = 5;

/**
 * Milliseconds between polls when the caller sets no interval.
 * @hime5 workers-otel.vitest-otlp.default-interval-millis
 */
const DEFAULT_INTERVAL_MILLIS = 20;

/**
 * Duration a wait polls before failing by default.
 * @hime5 workers-otel.vitest-otlp.default-timeout
 */
const DEFAULT_TIMEOUT = Duration.seconds(DEFAULT_TIMEOUT_SECONDS);

/**
 * Pause between polls by default.
 * @hime5 workers-otel.vitest-otlp.default-interval
 */
const DEFAULT_INTERVAL = Duration.millis(DEFAULT_INTERVAL_MILLIS);

/**
 * Matching items a wait expects when the caller sets no count.
 * @hime5 workers-otel.vitest-otlp.default-count
 */
const ONE = 1;

/**
 * Semantic conventions registry, Weaver binary and failure level used when semconv checking is
 * turned on without settings.
 * @hime5 workers-otel.vitest-otlp.default-semconv
 */
const DEFAULT_SEMCONV: ResolvedSemconv = {
  registry: "https://github.com/open-telemetry/semantic-conventions.git@v1.45.0[model]",
  weaver: "weaver",
  failOn: SEMCONV_LEVEL.violation,
};

/**
 * Settings of the Vitest plugin, chiefly whether and how to check telemetry against semantic
 * conventions.
 */
export interface OtlpOptions {
  readonly semconv?: SemconvOptions | true;
}

/** Fills the semconv settings a user left out with the defaults. */
const semconvConfig = (semconv: SemconvOptions | true): ResolvedSemconv => ({
  ...DEFAULT_SEMCONV,
  ...Option.getOrElse(
    Option.liftPredicate(semconv, (options) => options !== true),
    () => ({}),
  ),
});

/**
 * Vitest plugin that starts an OTLP receiver for each test file and optionally checks exported
 * telemetry against semantic conventions.
 */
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

/** Describes one kind of telemetry by decoding the requests the receiver got for its key. */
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

/**
 * Span telemetry decoded from the trace requests received.
 * @hime5 workers-otel.vitest-otlp.spans-signal
 */
const spans = signal<ReceivedSpan>("spans", "traces", decodeSpans);

/**
 * Log record telemetry decoded from the log requests received.
 * @hime5 workers-otel.vitest-otlp.logs-signal
 */
const logs = signal<ReceivedLogRecord>("log records", "logs", decodeLogs);

/**
 * Metric telemetry decoded from the metric requests received.
 * @hime5 workers-otel.vitest-otlp.metrics-signal
 */
const metrics = signal<ReceivedMetric>("metrics", "metrics", decodeMetrics);

/** Default filter of a wait that accepts every item. */
const everything = (): boolean => true;

/** Recognizes the failure that means too few items have arrived yet, so the wait retries. */
const isNotReceived = Predicate.isTagged("TelemetryNotReceived");

/** Polls one kind of telemetry until enough matching items arrive or the timeout passes. */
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

/**
 * Endpoints of the OTLP receiver for the current test file, to point the code under test at.
 * @hime5 workers-otel.vitest-otlp.receiver-address
 */
export const receiverAddress: Effect.Effect<ReceiverAddress, ReceiverNotRunning> =
  currentReceiver.pipe(Effect.map((receiver) => receiver.address));

/**
 * Every span the receiver has got so far.
 * @hime5 workers-otel.vitest-otlp.received-spans
 */
export const receivedSpans = spans.received;

/**
 * Every log record the receiver has got so far.
 * @hime5 workers-otel.vitest-otlp.received-logs
 */
export const receivedLogs = logs.received;

/**
 * Every metric the receiver has got so far.
 * @hime5 workers-otel.vitest-otlp.received-metrics
 */
export const receivedMetrics = metrics.received;

/** Waits until the expected spans have been exported to the receiver. */
export const waitForSpans = waitFor(spans);

/** Waits until the expected log records have been exported to the receiver. */
export const waitForLogs = waitFor(logs);

/** Waits until the expected metrics have been exported to the receiver. */
export const waitForMetrics = waitFor(metrics);

/**
 * Forgets everything received so far, so a test sees only the telemetry it causes.
 * @hime5 workers-otel.vitest-otlp.clear-telemetry
 */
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
