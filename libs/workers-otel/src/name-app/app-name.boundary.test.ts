import { Access, D1, DNS, Rules, Zone } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Resource } from "alchemy/Resource";
import { Stage } from "alchemy/Stage";
import { inMemoryState } from "alchemy/State";
import { Effect, Exit, Layer, Match, String as Str } from "effect";
import { assert, asyncProperty, constantFrom, record } from "fast-check";
import { expect, test } from "vite-plus/test";

import { appNamed } from "./app-name.ts";

/** @hime5 workers-otel.test.app-name.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.app-name.seed */
const SEED = 1;

/** @hime5 workers-otel.test.app-name.app-name */
const APP_NAME = "example";

/** @hime5 workers-otel.test.app-name.foreign-type */
const FOREIGN_TYPE = "Example.GitHub.Label";

type ForeignLabel = Resource<typeof FOREIGN_TYPE, { name: string }>;

const Label = Resource<ForeignLabel>(FOREIGN_TYPE);

/** @hime5 workers-otel.test.app-name.kind */
type Kind =
  | "database-unnamed"
  | "database-named"
  | "list"
  | "zone"
  | "organization"
  | "record"
  | "foreign";

/** @hime5 workers-otel.test.app-name.case-arb */
const caseArb = record({
  stackName: constantFrom(APP_NAME, `${APP_NAME}-zone`, "web", "other"),
  kind: constantFrom<Kind>(
    "database-unnamed",
    "database-named",
    "list",
    "zone",
    "organization",
    "record",
    "foreign",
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

const expectedDeploys = (stackName: string, kind: string, resourceName: string): boolean => {
  if (stackName !== APP_NAME && !Str.startsWith(`${APP_NAME}-`)(stackName)) {
    return false;
  }
  if (
    kind === "database-unnamed" ||
    kind === "zone" ||
    kind === "organization" ||
    kind === "record" ||
    kind === "foreign"
  ) {
    return true;
  }
  if (kind === "list") {
    return Str.startsWith(`${APP_NAME}_`)(resourceName);
  }
  return Str.startsWith(`${APP_NAME}-`)(resourceName);
};

const expectDeploy =
  (expected: boolean) =>
  (exit: Exit.Exit<unknown, unknown>): Effect.Effect<void> =>
    Effect.sync(() => {
      expect(Exit.isSuccess(exit)).toBe(expected);
    });

test("appNamed enforces stack and resource prefixes across Alchemy Cloudflare resources", () =>
  assert(
    asyncProperty(caseArb, ({ stackName, kind, resourceName }) => {
      const { prefix, requireAppPrefix } = appNamed(APP_NAME);
      const expected = expectedDeploys(stackName, kind, resourceName);

      expect(prefix).toBe(`${APP_NAME}-`);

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
            Match.when("record", () =>
              DNS.Record("Record", {
                zoneId: "zone",
                name: resourceName,
                type: "TXT",
                content: "x",
              }),
            ),
            Match.when("foreign", () => Label("Label", { name: resourceName })),
            Match.exhaustive,
          );
          yield* requireAppPrefix;
        }),
      ).pipe(
        Effect.provideService(Stage, "test"),
        Effect.scoped,
        Effect.exit,
        Effect.flatMap(expectDeploy(expected)),
        Effect.runPromise,
      );
    }),
    { numRuns: RUNS, seed: SEED },
  ));
