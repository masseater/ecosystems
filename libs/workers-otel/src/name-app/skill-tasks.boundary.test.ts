import { D1, Rules } from "@alchemy.run/cloudflare";
import type { Providers } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Stage } from "alchemy/Stage";
import { inMemoryState } from "alchemy/State";
import { Effect, Exit, Layer, Record as Rec } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { appNamed } from "./app-name.ts";

/** @hime5 workers-otel.test.name-app-skill-tasks.app */
const APP = "field-notes";

/** @hime5 workers-otel.test.name-app-skill-tasks.named */
const NAMED = appNamed(APP);

/** @hime5 workers-otel.test.name-app-skill-tasks.added-later */
type AddedLater = Effect.Effect<unknown, never, Providers>;

/** @hime5 workers-otel.test.name-app-skill-tasks.stack-body */
type StackBody = (later: AddedLater) => Effect.Effect<void, never, Providers | Stack>;

/** @hime5 workers-otel.test.name-app-skill-tasks.solutions */
const SOLUTIONS: Readonly<Record<string, StackBody>> = {
  start: (later) =>
    Effect.gen(function* start() {
      yield* D1.Database("Notes", {});
      yield* Rules.List("Blocked", { name: "blocked", kind: "ip", items: [] });
      yield* later;
    }),
  correct: (later) =>
    Effect.gen(function* correct() {
      yield* D1.Database("Notes", { name: `${NAMED.prefix}notes` });
      yield* Rules.List("Blocked", { name: "field_notes_blocked", kind: "ip", items: [] });
      yield* later;
      yield* NAMED.requireAppPrefix;
    }),
  checkedFirst: (later) =>
    Effect.gen(function* checkedFirst() {
      yield* NAMED.requireAppPrefix;
      yield* D1.Database("Notes", { name: `${NAMED.prefix}notes` });
      yield* Rules.List("Blocked", { name: "field_notes_blocked", kind: "ip", items: [] });
      yield* later;
    }),
  hyphenatedList: (later) =>
    Effect.gen(function* hyphenatedList() {
      yield* D1.Database("Notes", { name: `${NAMED.prefix}notes` });
      yield* Rules.List("Blocked", { name: `${NAMED.prefix}blocked`, kind: "ip", items: [] });
      yield* later;
      yield* NAMED.requireAppPrefix;
    }),
};

/** @hime5 workers-otel.test.name-app-skill-tasks.well-named */
const wellNamed: AddedLater = D1.Database("Cache", { name: `${NAMED.prefix}cache` });

/** @hime5 workers-otel.test.name-app-skill-tasks.misnamed */
const misnamed: AddedLater = D1.Database("Cache", { name: "cache" });

const deploys = (body: StackBody, later: AddedLater): Effect.Effect<boolean> =>
  Stack(APP, { providers: Layer.empty, state: inMemoryState() }, body(later)).pipe(
    Effect.provideService(Stage, "test"),
    Effect.scoped,
    Effect.exit,
    Effect.map(Exit.isSuccess),
  );

describe("skill task: check-alchemy-names", () => {
  test("the stack deploys while every name carries the app and stops when one does not", () =>
    Effect.gen(function* names() {
      const grades = yield* Effect.forEach(
        Rec.toEntries(SOLUTIONS),
        ([name, body]) =>
          Effect.all(
            { wellNamed: deploys(body, wellNamed), misnamed: deploys(body, misnamed) },
            { concurrency: 1 },
          ).pipe(Effect.map((grade) => [name, grade] as const)),
        { concurrency: 1 },
      );

      expect(Rec.fromEntries(grades)).toStrictEqual({
        start: { wellNamed: true, misnamed: true },
        correct: { wellNamed: true, misnamed: false },
        checkedFirst: { wellNamed: true, misnamed: true },
        hyphenatedList: { wellNamed: false, misnamed: false },
      });
    }).pipe(Effect.runPromise));
});
