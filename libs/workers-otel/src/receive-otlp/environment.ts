import {
  Array as Arr,
  Config,
  ConfigProvider,
  Effect,
  Option,
  Predicate,
  Record,
  pipe,
} from "effect";

import type { ReceiverAddress } from "#/telemetry/index.ts";

/** Environment variables as read from a process, any of which may be missing. */
export type Environment = Readonly<Record<string, string | undefined>>;

/**
 * Empty value that clears a per-signal endpoint so the shared receiver endpoint applies.
 * @hime5 workers-otel.environment.unset
 */
const UNSET = "";

/**
 * Variables that send all three signals over OTLP to the shared endpoint, overriding per-signal
 * endpoints.
 * @hime5 workers-otel.environment.pointed
 */
const POINTED = {
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: UNSET,
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: UNSET,
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: UNSET,
  OTEL_TRACES_EXPORTER: "otlp",
  OTEL_METRICS_EXPORTER: "otlp",
  OTEL_LOGS_EXPORTER: "otlp",
} as const;

/**
 * Short export delays and intervals so telemetry reaches the receiver within a test, unless the
 * user set them.
 * @hime5 workers-otel.environment.quick-export
 */
const QUICK_EXPORT = {
  OTEL_BSP_SCHEDULE_DELAY: "50",
  OTEL_BLRP_SCHEDULE_DELAY: "50",
  OTEL_METRIC_EXPORT_INTERVAL: "100",
  OTEL_METRIC_EXPORT_TIMEOUT: "100",
} as const;

/**
 * Variable that picks the OTLP protocol, deciding whether the HTTP or gRPC endpoint is used.
 * @hime5 workers-otel.environment.protocol
 */
const PROTOCOL = "OTEL_EXPORTER_OTLP_PROTOCOL";

/** Reads one environment variable as a name and value pair when it is set. */
const readVariable = (name: string): Effect.Effect<Option.Option<readonly [string, string]>> =>
  Config.option(Config.String(name)).pipe(
    Effect.map(Option.map((value): readonly [string, string] => [name, value])),
    Effect.orDie,
  );

/**
 * Config provider over the live process environment, so changes made after startup are seen.
 * @hime5 workers-otel.environment.fresh-provider
 */
const freshProvider = ConfigProvider.fromEnv();

/**
 * Reads the protocol and export timing variables the user may have set.
 * @hime5 workers-otel.environment.read-all
 */
const readAll = Effect.all(Arr.map([PROTOCOL, ...Record.keys(QUICK_EXPORT)], readVariable), {
  concurrency: 1,
});

/**
 * The user's current OTLP protocol and timing settings, read from the live environment.
 * @hime5 workers-otel.environment.current-environment
 */
const currentEnvironment: Effect.Effect<Environment> = pipe(
  readAll,
  Effect.map((found) => Record.fromEntries(Arr.getSomes(found))),
  Effect.provideService(ConfigProvider.ConfigProvider, freshProvider),
);

/**
 * Picks the receiver's gRPC endpoint when the protocol asks for gRPC and the HTTP one otherwise.
 */
const endpointFor =
  (address: ReceiverAddress) =>
  (env: Environment): string =>
    Option.match(
      Option.liftPredicate(env[PROTOCOL], (protocol) => protocol === "grpc"),
      { onNone: () => address.httpEndpoint, onSome: () => address.grpcEndpoint },
    );

/**
 * Variables that point an OpenTelemetry SDK at the receiver while keeping the timings the user
 * chose.
 */
export const receiverEnvironment =
  (address: ReceiverAddress) =>
  (env: Environment): Readonly<Record<string, string>> => ({
    ...pipe(
      QUICK_EXPORT,
      Record.filter((_value, name) => Predicate.isUndefined(env[name])),
    ),
    ...POINTED,
    OTEL_EXPORTER_OTLP_ENDPOINT: endpointFor(address)(env),
  });

/**
 * Variables that point an OpenTelemetry SDK at the receiver, given the environment as it is now.
 */
export const receiverEnvironmentNow = (
  address: ReceiverAddress,
): Effect.Effect<Readonly<Record<string, string>>> =>
  currentEnvironment.pipe(Effect.map(receiverEnvironment(address)));
