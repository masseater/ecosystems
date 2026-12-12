import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Option } from "effect";
import { constant, constantFrom, integer, oneof, record } from "fast-check";

import { receiverEnvironment } from "./environment.ts";

/** @hime5 workers-otel.test.environment.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.environment.one */
const ONE = 1;

/** @hime5 workers-otel.test.environment.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.environment.authority */
const AUTHORITY =
  "libs/workers-otel/src/receive-otlp/environment.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.environment.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.environment.protocol-arb */
const protocolArb = oneof(
  constant(Option.none<string>()),
  constantFrom("grpc", "http/protobuf", "http/json").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.environment.traces-endpoint-arb */
const tracesEndpointArb = oneof(
  constant(Option.none<string>()),
  constantFrom("https://collector.example/v1/traces").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.environment.env-arb */
const envArb = record({
  httpPort: integer({ min: 1000, max: 65_000 }),
  grpcPort: integer({ min: 1000, max: 65_000 }),
  protocol: protocolArb,
  existingTracesEndpoint: tracesEndpointArb,
});

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const expectedEndpoint = (
  httpPort: number,
  grpcPort: number,
  protocol: Option.Option<string>,
): string => {
  if (Option.contains(protocol, "grpc")) {
    return `http://127.0.0.1:${grpcPort}`;
  }
  return `http://127.0.0.1:${httpPort}`;
};

oracleProperty({
  id: "workers-otel.receive-otlp.environment",
  owns: ["src/receive-otlp/environment.ts#receiverEnvironment"],
  law: {
    statement:
      "receiverEnvironment selects grpcEndpoint iff OTEL_EXPORTER_OTLP_PROTOCOL is 'grpc' (else httpEndpoint), empties all three signal-specific endpoints, and sets otlp exporters.",
    authority: AUTHORITY,
    limits: "OTEL_* environment variable dictionary.",
  },
  histories: {
    arbitrary: envArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ httpPort, grpcPort, protocol }) => ({
    endpoint: expectedEndpoint(httpPort, grpcPort, protocol),
    tracesEndpoint: "",
    metricsEndpoint: "",
    logsEndpoint: "",
    exporters: ["otlp", "otlp", "otlp"],
  }),
  driver: ({ httpPort, grpcPort, protocol, existingTracesEndpoint }, observe) => {
    const env = receiverEnvironment({
      httpEndpoint: `http://127.0.0.1:${httpPort}`,
      grpcEndpoint: `http://127.0.0.1:${grpcPort}`,
    })({
      ...Option.match(protocol, {
        onNone: () => ({}),
        onSome: (value) => ({ OTEL_EXPORTER_OTLP_PROTOCOL: value }),
      }),
      ...Option.match(existingTracesEndpoint, {
        onNone: () => ({}),
        onSome: (value) => ({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: value }),
      }),
    });
    observe("summary", {
      endpoint: env["OTEL_EXPORTER_OTLP_ENDPOINT"],
      tracesEndpoint: env["OTEL_EXPORTER_OTLP_TRACES_ENDPOINT"],
      metricsEndpoint: env["OTEL_EXPORTER_OTLP_METRICS_ENDPOINT"],
      logsEndpoint: env["OTEL_EXPORTER_OTLP_LOGS_ENDPOINT"],
      exporters: [
        env["OTEL_TRACES_EXPORTER"],
        env["OTEL_METRICS_EXPORTER"],
        env["OTEL_LOGS_EXPORTER"],
      ],
    });
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "receiver environment isolates test OTLP traffic",
      expected,
    }),
});
