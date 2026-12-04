import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Schema, pipe } from "effect";
import { expect } from "vite-plus/test";

import { AUDIT_RULES } from "./audit-rules.ts";

const FIXTURES = new URL("../../../../fixtures/audit", import.meta.url).pathname;

const ExpectedFiles = Schema.String.pipe(Schema.Array, Schema.fromJsonString);

const everyRuleHasFixtures = Effect.gen(function* everyRuleHasFixtures() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const expected = yield* Effect.forEach(
    AUDIT_RULES,
    (rule) =>
      fs
        .readFileString(path.join(FIXTURES, rule.id, "expected.json"))
        .pipe(Effect.flatMap(Schema.decodeEffect(ExpectedFiles))),
    { concurrency: 1 },
  );

  expect(pipe(expected, Arr.every(Arr.isReadonlyArrayNonEmpty))).toBe(true);
});

layer(nodeServices)("AUDIT_RULES", (it) => {
  it.effect("gives every rule fixtures that it must report", () => everyRuleHasFixtures);
});
