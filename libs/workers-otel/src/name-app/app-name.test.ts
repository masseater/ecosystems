import { Access, D1, Rules, Zone } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Stage } from "alchemy/Stage";
import { inMemoryState } from "alchemy/State";
import { Effect, Exit, Layer, Match } from "effect";
import { expect, test } from "vite-plus/test";

import { appNamed } from "./app-name.ts";

/**
 * App name the stack and its resources must start with in the naming cases.
 * @hime5 workers-otel.test.app-name.app-name
 */
const APP_NAME = "example";

/**
 * Check yielded at the end of each test stack that fails the deploy when a resource or the stack
 * itself is not named after the app.
 */
const { requireAppPrefix } = appNamed(APP_NAME);

/**
 * One Cloudflare resource a test stack declares: a D1 database, an IP list, a zone or an Access
 * organization, each with the name under test.
 */
type Resource =
  | Readonly<{ type: "database"; props: Readonly<{ name?: string }> }>
  | Readonly<{ type: "list"; name: string }>
  | Readonly<{ type: "zone"; name: string }>
  | Readonly<{ type: "organization"; name: string }>;

/**
 * Deploys a throwaway in-memory stack holding one resource and reports whether the app prefix check
 * let it through.
 */
const deploys = (stackName: string, resource: Resource): Promise<boolean> =>
  Effect.runPromise(
    Stack(
      stackName,
      { providers: Layer.empty, state: inMemoryState() },
      Effect.gen(function* stack() {
        yield* Match.value(resource).pipe(
          Match.discriminatorsExhaustive("type")({
            database: ({ props }) => D1.Database("DB", props),
            list: ({ name }) => Rules.List("List", { name, kind: "ip", items: [] }),
            zone: ({ name }) => Zone.Zone("Zone", { name }),
            organization: ({ name }) =>
              Access.Organization("ZeroTrust", {
                name,
                authDomain: `${name}.cloudflareaccess.com`,
              }),
          }),
        );
        yield* requireAppPrefix;
      }),
    ).pipe(
      Effect.provideService(Stage, "test"),
      Effect.scoped,
      Effect.exit,
      Effect.map(Exit.isSuccess),
    ),
  );

test.each<Readonly<{ stackName: string; resource: Resource; expected: boolean }>>([
  { stackName: APP_NAME, resource: { type: "database", props: {} }, expected: true },
  {
    stackName: APP_NAME,
    resource: { type: "database", props: { name: `${APP_NAME}-db` } },
    expected: true,
  },
  {
    stackName: APP_NAME,
    resource: { type: "database", props: { name: "web-db" } },
    expected: false,
  },
  { stackName: "web", resource: { type: "database", props: {} }, expected: false },
  { stackName: APP_NAME, resource: { type: "zone", name: "example.com" }, expected: true },
  { stackName: APP_NAME, resource: { type: "organization", name: "team" }, expected: true },
  {
    stackName: APP_NAME,
    resource: { type: "list", name: `${APP_NAME}_redirects` },
    expected: true,
  },
  {
    stackName: APP_NAME,
    resource: { type: "list", name: `${APP_NAME}-redirects` },
    expected: false,
  },
])("stack $stackName with $resource deploys: $expected", ({ stackName, resource, expected }) =>
  expect(deploys(stackName, resource)).resolves.toBe(expected),
);
