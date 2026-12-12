import { Access, D1, Rules, Zone } from "@alchemy.run/cloudflare";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Stack } from "alchemy";
import { Stage } from "alchemy/Stage";
import { inMemoryState } from "alchemy/State";
import { Effect, Exit, Layer, Match, String as Str } from "effect";
import { constantFrom, record } from "fast-check";

import { appNamed } from "./app-name.ts";

/** @hime5 workers-otel.test.app-name.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.app-name.one */
const ONE = 1;

/** @hime5 workers-otel.test.app-name.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.app-name.app-name */
const APP_NAME = "example";

/** @hime5 workers-otel.test.app-name.authority */
const AUTHORITY = "libs/workers-otel/AGENTS.md and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.app-name.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.app-name.case-arb */
const caseArb = record({
  stackName: constantFrom(APP_NAME, "web", "other"),
  kind: constantFrom<"database-unnamed" | "database-named" | "list" | "zone" | "organization">(
    "database-unnamed",
    "database-named",
    "list",
    "zone",
    "organization",
  ),
  resourceName: constantFrom(
    `${APP_NAME}-db`,
    "web-db",
    `${APP_NAME}_redirects`,
    `${APP_NAME}-redirects`,
    "example.com",
    "team",
  ),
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

oracleProperty({
  id: "workers-otel.name-app.require-app-prefix",
  owns: ["src/name-app/app-name.ts#appNamed"],
  law: {
    statement:
      "Stack deployment succeeds iff stackName equals APP_NAME and named resources start with APP_NAME- (or APP_NAME_ for Rules.List), while zones, organizations, and unnamed resources are exempt.",
    authority: AUTHORITY,
    limits: "In-memory Alchemy stack check without live cloud providers.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ stackName, kind, resourceName }) => {
    if (stackName !== APP_NAME) {
      return false;
    }
    if (kind === "database-unnamed" || kind === "zone" || kind === "organization") {
      return true;
    }
    if (kind === "list") {
      return Str.startsWith(`${APP_NAME}_`)(resourceName);
    }
    return Str.startsWith(`${APP_NAME}-`)(resourceName);
  },
  driver: ({ stackName, kind, resourceName }, observe) => {
    const { requireAppPrefix } = appNamed(APP_NAME);
    return Stack(
      stackName,
      { providers: Layer.empty, state: inMemoryState() },
      Effect.gen(function* stack() {
        yield* Match.value(kind).pipe(
          Match.when("database-unnamed", () => D1.Database("DB", {})),
          Match.when("database-named", () => D1.Database("DB", { name: resourceName })),
          Match.when("list", () =>
            Rules.List("List", { name: resourceName, kind: "ip", items: [] }),
          ),
          Match.when("zone", () => Zone.Zone("Zone", { name: resourceName })),
          Match.when("organization", () =>
            Access.Organization("ZeroTrust", {
              name: resourceName,
              authDomain: `${resourceName}.cloudflareaccess.com`,
            }),
          ),
          Match.exhaustive,
        );
        yield* requireAppPrefix;
      }),
    ).pipe(
      Effect.provideService(Stage, "test"),
      Effect.scoped,
      Effect.exit,
      Effect.andThen((exit) =>
        Effect.sync(() => {
          observe("deploys", Exit.isSuccess(exit));
        }),
      ),
      Effect.runPromise,
    );
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "deploys",
      law: "stack naming rule matches specification",
      expected,
    }),
});
