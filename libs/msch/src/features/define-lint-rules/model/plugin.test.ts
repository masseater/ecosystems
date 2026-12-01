import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { fixtureLayer } from "#/shared/lib/repository.test.support.ts";
import { namesRule, sourceFiles, testsBySlice } from "#/shared/lib/rule-tests.test.support.ts";

import { mschLintPlugin } from "./plugin.ts";

const SLICE = "features/define-lint-rules";
const VALID = "valid:";
const INVALID = "invalid:";

const everyRuleHasExamples = Effect.gen(function* everyRuleHasExamples() {
  const files = yield* sourceFiles;
  const text = Option.getOrElse(Rec.get(testsBySlice(files), SLICE), () => "");
  const missing = pipe(
    Rec.keys(mschLintPlugin.rules),
    Arr.filter((rule) => !namesRule(rule)(text)),
  );
  expect(missing).toStrictEqual([]);
  expect([Str.includes(VALID)(text), Str.includes(INVALID)(text)]).toStrictEqual([true, true]);
});

layer(fixtureLayer)("every msch-lint rule is proven by its tests", (it) => {
  it.effect("names each rule in a test of the slice that runs it", () => everyRuleHasExamples);
});
