import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Option, Schema, pipe } from "effect";
import { boolean, constantFrom, record } from "fast-check";

import { configOf, withOtelEnv } from "./lapse-config.ts";

/** @hime5 workers-otel.test.lapse.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.lapse.one */
const ONE = 1;

/** @hime5 workers-otel.test.lapse.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.lapse.authority */
const AUTHORITY = "libs/workers-otel/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.lapse.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.lapse.otel-enabled */
const OtelEnabled = Schema.Struct({ enabled: Schema.Boolean });

/** @hime5 workers-otel.test.lapse.otel-experimental */
const OtelExperimental = Schema.Struct({ openTelemetry: OtelEnabled });

/** @hime5 workers-otel.test.lapse.otel-config */
const OtelConfig = Schema.Struct({
  test: Schema.Struct({ experimental: OtelExperimental }),
});

/** @hime5 workers-otel.test.lapse.cached-task */
const CachedTask = Schema.Struct({
  cache: Schema.Struct({ untrackedEnv: Schema.Array(Schema.String) }),
});

const decodeOtelConfig = Schema.decodeUnknownOption(OtelConfig);
const decodeCachedTask = Schema.decodeUnknownOption(CachedTask);

/** @hime5 workers-otel.test.lapse.case-arb */
const caseArb = record({
  hasEndpoint: boolean(),
  endpoint: constantFrom("http://127.0.0.1:4318", "http://localhost:4318"),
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

const endpointOption = (hasEndpoint: boolean, endpoint: string): Option.Option<string> => {
  if (hasEndpoint) {
    return Option.some(endpoint);
  }
  return Option.none();
};

oracleProperty({
  id: "workers-otel.lapse.config-and-otel-env",
  owns: ["src/lapse-config.ts#configOf", "src/lapse-config.ts#withOtelEnv"],
  law: {
    statement:
      "configOf enables Vitest openTelemetry iff an endpoint is present, and withOtelEnv appends OTEL_* to test task untrackedEnv while preserving other tasks.",
    authority: AUTHORITY,
    limits: "Pure configuration transformation for Vitest and Vite Task.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ hasEndpoint }) => ({
    otelEnabled: hasEndpoint,
    untrackedEnv: ["OTEL_*"],
    buildTask: "vp build",
  }),
  driver: ({ hasEndpoint, endpoint }, observe) => {
    const cfg = configOf(endpointOption(hasEndpoint, endpoint));
    const enabled = pipe(
      decodeOtelConfig(cfg),
      Option.map((parsed) => parsed.test.experimental.openTelemetry.enabled),
      Option.getOrElse(() => false),
    );
    const updated = withOtelEnv({
      name: "root",
      run: {
        remoteCache: "x",
        tasks: {
          test: { command: "vp test run", cache: { input: ["src/**"] } },
          build: "vp build",
        },
      },
    });
    const untrackedEnv = pipe(
      decodeCachedTask(updated.run.tasks.test),
      Option.map((task) => task.cache.untrackedEnv),
      Option.getOrElse((): readonly string[] => []),
    );
    observe("summary", {
      otelEnabled: enabled,
      untrackedEnv,
      buildTask: updated.run.tasks.build,
    });
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "lapse config and OTEL env wiring match specification",
      expected,
    }),
});
