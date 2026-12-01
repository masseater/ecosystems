import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { fixtureLayer } from "./repository.test.support.ts";
import {
  isTest,
  namesRule,
  sliceOf,
  sourceFiles,
  testsBySlice,
} from "./rule-tests.test.support.ts";
import type { SourceFile } from "./rule-tests.test.support.ts";

const DECLARED = /RuleName = "(?<rule>[a-z-]+)"/gu;
const EMPTY = "toStrictEqual([])";

interface Declared {
  readonly rule: string;
  readonly slice: string;
}

const declaredRules = (files: readonly SourceFile[]): readonly Declared[] =>
  pipe(
    files,
    Arr.filter(({ name }) => !isTest(name)),
    Arr.flatMap(({ name, text }) =>
      pipe(
        text,
        Str.matchAll(DECLARED),
        Arr.fromIterable,
        Arr.flatMap(({ groups }) =>
          pipe(Option.fromNullishOr(groups), Option.flatMap(Rec.get("rule")), Option.toArray),
        ),
        Arr.map((rule): Declared => ({ rule, slice: sliceOf(name) })),
      ),
    ),
  );

const gapsOf =
  (tests: Readonly<Record<string, string>>) =>
  ({ rule, slice }: Declared): readonly string[] => {
    const text = Option.getOrElse(Rec.get(tests, slice), () => "");
    return [
      ...Arr.filter([`${slice}: no test reports ${rule}`], () => !namesRule(rule)(text)),
      ...Arr.filter([`${slice}: no test passes without ${rule}`], () => !Str.includes(EMPTY)(text)),
    ];
  };

const everyCheckHasExamples = Effect.gen(function* everyCheckHasExamples() {
  const files = yield* sourceFiles;
  const tests = testsBySlice(files);
  const missing = pipe(declaredRules(files), Arr.flatMap(gapsOf(tests)));
  expect(missing).toStrictEqual([]);
});

layer(fixtureLayer)("every rule of msch is proven by its tests", (it) => {
  it.effect(
    "has a test in the slice that declares each check rule which reports it and one that passes",
    () => everyCheckHasExamples,
  );
});
