import { Access, D1, Rules, Zone } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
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

const expectedDeploys = (stackName: string, kind: string, resourceName: string): boolean => {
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
};

test("appNamed enforces stack and resource prefixes across Alchemy Cloudflare resources", () =>
  assert(
    asyncProperty(caseArb, ({ stackName, kind, resourceName }) => {
      const { prefix, requireAppPrefix } = appNamed(APP_NAME);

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
            Match.exhaustive,
          );
          yield* requireAppPrefix;
        }),
      ).pipe(
        Effect.provideService(Stage, "test"),
        Effect.scoped,
        Effect.exit,
        Effect.flatMap((exit) =>
          Effect.sync(() => {
            expect(Exit.isSuccess(exit)).toBe(expectedDeploys(stackName, kind, resourceName));
          }),
        ),
        Effect.runPromise,
      );
    }),
    { numRuns: RUNS, seed: SEED },
  ));
