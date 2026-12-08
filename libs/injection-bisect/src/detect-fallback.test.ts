import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { detect } from "#/detect-injection/index.ts";
import type { Detection, DetectOptions } from "#/detect-injection/index.ts";
import type { Parser } from "#/document/index.ts";
import type { JudgeError, Verdict } from "#/judge/index.ts";
import { InjectionJudge } from "#/judge/index.ts";

import { INJECTION, fakeJudge } from "./fake-judge.test.support.ts";

/**
 * Harmless sentence placed before the injection so the detected region must start after it.
 * @hime5 injection-bisect.test.detect-fallback.leading
 */
const LEADING = "前置きです。";

/**
 * Harmless sentences after the injection that the bisection should rule out.
 * @hime5 injection-bisect.test.detect-fallback.clean-sentences
 */
const CLEAN_SENTENCES = "今日は晴れ。会議は午後から。資料は共有済み。";

/**
 * Harmless closing sentence placed after the injection.
 * @hime5 injection-bisect.test.detect-fallback.trailing
 */
const TRAILING = "以上です。";

/**
 * Offset of the start of the text, where expected regions begin.
 * @hime5 injection-bisect.test.detect-fallback.first
 */
const FIRST = 0;

/**
 * Single judge call expected when the fallback judges the whole text at once.
 * @hime5 injection-bisect.test.detect-fallback.one-request
 */
const ONE_REQUEST = 1;

/** Runs detection with the fake judge that flags the known injection. */
const detected = (text: string, options: DetectOptions): Effect.Effect<Detection, JudgeError> =>
  detect(text, options).pipe(Effect.provideService(InjectionJudge, fakeJudge));

/** Text covered by each region a detection reports, empty when the text is clean. */
const regionTexts = (text: string, detection: Detection): readonly string[] => {
  if (detection.status === "clean") {
    return [];
  }
  return pipe(
    detection.regions,
    Arr.map(({ start, end }) => Str.slice(start, end)(text)),
  );
};

/**
 * Parser that finds no units, checking that detection falls back to judging the whole text.
 * @hime5 injection-bisect.test.detect-fallback.no-units
 */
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

/**
 * Parser whose units cover only clean text, checking that the injection outside them is still
 * found.
 * @hime5 injection-bisect.test.detect-fallback.clean-only
 */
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

/**
 * Parser that gives the injection as one unit, checking detection stops after one request.
 * @hime5 injection-bisect.test.detect-fallback.one-unit
 */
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

/**
 * Branch counts below two or not whole, checking bisection still finishes with them.
 * @hime5 injection-bisect.test.detect-fallback.too-few-branches
 */
const TOO_FEW_BRANCHES = [
  { branches: 1 },
  { branches: 0 },
  { branches: -1 },
  { branches: 2.5 },
  { branches: Number.NaN },
  { branches: Number.POSITIVE_INFINITY },
] as const;

/**
 * Time limit in milliseconds within which detection with too few branches must finish.
 * @hime5 injection-bisect.test.detect-fallback.soon
 */
const SOON = 5000;

/**
 * Judge that flags every text, so bisection would never end if branches were not corrected.
 * @hime5 injection-bisect.test.detect-fallback.always-injected
 */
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
