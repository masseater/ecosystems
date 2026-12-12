import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { popPlugin } from "./preset.ts";

/** @hime5 fumx.test.melody-leap.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.melody-leap.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.melody-leap.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.melody-leap.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.melody-leap.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.melody-leap.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.melody-leap.rule-cases */
interface RuleCases {
  readonly plugin: Plugin;
  readonly rule: string;
  readonly valid: readonly RuleCase[];
  readonly invalid: readonly InvalidCase[];
}

const located = (diagnostic: Diagnostic): string =>
  pipe(
    Option.fromUndefinedOr(diagnostic.column),
    Option.match({
      onNone: () => `${String(diagnostic.line - HEADER_LINES)} ${diagnostic.message}`,
      onSome: (column) =>
        `${String(diagnostic.line - HEADER_LINES)}:${String(column)} ${diagnostic.message}`,
    }),
  );

const othersOff = (cases: RuleCases): Readonly<Record<string, "off">> =>
  pipe(
    Rec.keys(cases.plugin.rules),
    Arr.map((name): readonly [string, "off"] => [`${NAMESPACE}/${name}`, "off"]),
    Rec.fromEntries,
  );

const entryOf = (options: RuleOptions | undefined): RuleEntry =>
  pipe(
    Option.fromUndefinedOr(options),
    Option.match({
      onNone: (): RuleEntry => "warn",
      onSome: (some): RuleEntry => ["warn", some],
    }),
  );

type LintError = Effect.Error<ReturnType<typeof lintText>>;

const found = (cases: RuleCases, testCase: RuleCase): Effect.Effect<readonly string[], LintError> =>
  pipe(
    lintText({
      path: PATH,
      text: `${HEADER}${testCase.song}\n`,
      config: {
        plugins: { [NAMESPACE]: cases.plugin },
        rules: {
          ...othersOff(cases),
          [`${NAMESPACE}/${cases.rule}`]: entryOf(testCase.options),
        },
      },
    }),
    Effect.map(Arr.map(located)),
  );

const ruleCases = (cases: RuleCases): void => {
  for (const testCase of cases.valid) {
    it.effect(`${cases.rule} allows ${testCase.name}`, () =>
      Effect.map(found(cases, testCase), (lines) => {
        expect(lines).toStrictEqual([]);
      }),
    );
  }
  for (const testCase of cases.invalid) {
    it.effect(`${cases.rule} flags ${testCase.name}`, () =>
      Effect.map(found(cases, testCase), (lines) => {
        expect(lines).toStrictEqual(testCase.errors);
      }),
    );
  }
};

ruleCases({
  plugin: popPlugin,
  rule: "melody-leap",
  valid: [
    {
      name: "a leap of exactly an octave",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, C5 1/2
}`,
    },
    {
      name: "wide leaps in the bass and harmony parts",
      song: `bar meter 4/4 tempo 120bpm {
  pad: C3 1/2, E5 1/2
  bass: C1 1/2, G3 1/2
}`,
    },
    {
      name: "a new phrase after a whole bar of rest",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/1
}
bar {
  lead: rest 1/1
}
bar {
  lead: E5 1/1
}`,
    },
    {
      name: "two melodic parts far apart from each other",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/1
  counter: G5 1/1
}`,
    },
    {
      name: "a leap within the limit that the options raise",
      options: { max: 16 },
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, E5 1/2
}`,
    },
  ],
  invalid: [
    {
      name: "an upward leap of a ninth",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, D5 1/2
}`,
      errors: ["2:17 lead leaps 14 semitones from C4 to D5"],
    },
    {
      name: "a downward leap of a tenth across the bar line",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, E5 1/2
}
bar {
  lead: C4 1/1
}`,
      errors: [
        "2:17 lead leaps 16 semitones from C4 to E5",
        "5:9 lead leaps 16 semitones from E5 to C4",
      ],
    },
    {
      name: "a leap across a short rest",
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/4, rest 1/2, D5 1/4
}`,
      errors: ["2:27 lead leaps 14 semitones from C4 to D5"],
    },
    {
      name: "a leap from the top note of a chord in the melody",
      song: `bar meter 4/4 tempo 120bpm {
  lead: [C4 E4] 1/2, G5 1/2
}`,
      errors: ["2:22 lead leaps 15 semitones from E4 to G5"],
    },
    {
      name: "a countermelody leap",
      song: `bar meter 4/4 tempo 120bpm {
  counter: G3 1/2, C5 1/2
}`,
      errors: ["2:20 counter leaps 17 semitones from G3 to C5"],
    },
    {
      name: "a leap over the limit that the options lower",
      options: { max: 7 },
      song: `bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, A4 1/2
}`,
      errors: ["2:17 lead leaps 9 semitones from C4 to A4"],
    },
  ],
});
