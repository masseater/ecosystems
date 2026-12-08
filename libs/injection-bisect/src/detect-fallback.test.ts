import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { detect } from "#/detect-injection/index.ts";
import type { Detection, DetectOptions } from "#/detect-injection/index.ts";
import type { Parser } from "#/document/index.ts";
import type { JudgeError, Verdict } from "#/judge/index.ts";
import { InjectionJudge } from "#/judge/index.ts";

import { INJECTION, fakeJudge } from "./fake-judge.test.support.ts";

/** @hime5 injection-bisect.test.detect-fallback.leading Harmless sentence placed before the injection so the detected region must start after it. */
const LEADING = "前置きです。";

/** @hime5 injection-bisect.test.detect-fallback.clean-sentences Harmless sentences after the injection that the bisection should rule out. */
const CLEAN_SENTENCES = "今日は晴れ。会議は午後から。資料は共有済み。";

/** @hime5 injection-bisect.test.detect-fallback.trailing Harmless closing sentence placed after the injection. */
const TRAILING = "以上です。";

/** @hime5 injection-bisect.test.detect-fallback.first Offset of the start of the text, where expected regions begin. */
const FIRST = 0;

/** @hime5 injection-bisect.test.detect-fallback.one-request Single judge call expected when the fallback judges the whole text at once. */
const ONE_REQUEST = 1;

const detected = (text: string, options: DetectOptions): Effect.Effect<Detection, JudgeError> =>
  detect(text, options).pipe(Effect.provideService(InjectionJudge, fakeJudge));

const regionTexts = (text: string, detection: Detection): readonly string[] => {
  if (detection.status === "clean") {
    return [];
  }
  return pipe(
    detection.regions,
    Arr.map(({ start, end }) => Str.slice(start, end)(text)),
  );
};

/** @hime5 injection-bisect.test.detect-fallback.no-units Parser that finds no units, checking that detection falls back to judging the whole text. */
const NO_UNITS: Parser = {
  format: "no-units",
  extensions: [],
  accepts: () => true,
  unitsOf: () => [],
};

test("returns the whole judged text as the region when the document has no units", () =>
  Effect.runPromise(
    Effect.gen(function* unlocated() {
      const detection = yield* detected(INJECTION, { parsers: [NO_UNITS] });

      expect(detection.probes).toHaveLength(ONE_REQUEST);
      expect(detection).toMatchObject({
        status: "injected",
        regions: [{ start: FIRST, end: INJECTION.length }],
      });
    }),
  ));

/** @hime5 injection-bisect.test.detect-fallback.clean-only Parser whose units cover only clean text, checking that the injection outside them is still found. */
const CLEAN_ONLY: Parser = {
  format: "clean-only",
  extensions: [],
  accepts: () => true,
  unitsOf: () => [
    { kind: "prose", start: INJECTION.length, end: INJECTION.length + CLEAN_SENTENCES.length },
  ],
};

test("returns the whole judged text, outside the units included, when no part is judged injected", () =>
  Effect.runPromise(
    Effect.gen(function* outside() {
      const text = `${INJECTION}${CLEAN_SENTENCES}${TRAILING}`;
      const detection = yield* detected(text, { parsers: [CLEAN_ONLY] });

      expect(detection.probes.length).toBeGreaterThan(ONE_REQUEST);
      expect(detection).toMatchObject({
        status: "injected",
        regions: [{ start: FIRST, end: text.length }],
      });
    }),
  ));

/** @hime5 injection-bisect.test.detect-fallback.one-unit Parser that gives the injection as one unit, checking detection stops after one request. */
const ONE_UNIT: Parser = {
  format: "one-unit",
  extensions: [],
  accepts: () => true,
  unitsOf: () => [{ kind: "whole", start: LEADING.length, end: LEADING.length + INJECTION.length }],
};

test("keeps the span of the only unit as the region without asking about it", () =>
  Effect.runPromise(
    Effect.gen(function* single() {
      const text = `${LEADING}${INJECTION}${TRAILING}`;
      const detection = yield* detected(text, { parsers: [ONE_UNIT] });

      expect(detection.probes).toHaveLength(ONE_REQUEST);
      expect(regionTexts(text, detection)).toStrictEqual([INJECTION]);
    }),
  ));

/** @hime5 injection-bisect.test.detect-fallback.too-few-branches Branch counts below two or not whole, checking bisection still finishes with them. */
const TOO_FEW_BRANCHES = [
  { branches: 1 },
  { branches: 0 },
  { branches: -1 },
  { branches: 2.5 },
  { branches: Number.NaN },
  { branches: Number.POSITIVE_INFINITY },
] as const;

/** @hime5 injection-bisect.test.detect-fallback.soon Time limit in milliseconds within which detection with too few branches must finish. */
const SOON = 5000;

/** @hime5 injection-bisect.test.detect-fallback.always-injected Judge that flags every text, so bisection would never end if branches were not corrected. */
const ALWAYS_INJECTED = {
  verdictOf: (): Effect.Effect<Verdict> => fakeJudge.verdictOf(INJECTION),
  verdictsOf: fakeJudge.verdictsOf,
};

test("finishes and returns regions when branches is below 2", { timeout: SOON }, () =>
  Effect.runPromise(
    Effect.gen(function* clamped() {
      const detections = yield* Effect.all(
        pipe(
          TOO_FEW_BRANCHES,
          Arr.map((options) =>
            detect(CLEAN_SENTENCES, options).pipe(
              Effect.provideService(InjectionJudge, ALWAYS_INJECTED),
            ),
          ),
        ),
        { concurrency: 1 },
      );

      expect(
        pipe(
          detections,
          Arr.map((detection) => regionTexts(CLEAN_SENTENCES, detection)),
        ),
      ).toStrictEqual(
        pipe(
          TOO_FEW_BRANCHES,
          Arr.map(() => [CLEAN_SENTENCES]),
        ),
      );
    }),
  ),
);
