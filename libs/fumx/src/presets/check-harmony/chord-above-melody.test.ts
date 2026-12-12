import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { harmonyPlugin } from "./preset.ts";

/** @hime5 fumx.test.chord-above-melody.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.chord-above-melody.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.chord-above-melody.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.chord-above-melody.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.chord-above-melody.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.chord-above-melody.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.chord-above-melody.rule-cases */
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
  plugin: harmonyPlugin,
  rule: "chord-above-melody",
  valid: [
    {
      name: "a chord below the melody",
      song: `bar meter 4/4 tempo 120bpm {
  lead: rest 1/4, C5 3/4
  pad: [C4 E4 G4] 1/1
}`,
    },
    {
      name: "a chord note on the melody note",
      song: `bar meter 4/4 tempo 120bpm {
  lead: rest 1/4, G4 3/4
  pad: [C4 E4 G4] 1/1
}`,
    },
    {
      name: "a countermelody above the melody",
      song: `bar meter 4/4 tempo 120bpm {
  lead: rest 1/4, G4 3/4
  counter: C5 1/1
}`,
    },
  ],
  invalid: [
    {
      name: "a chord note above the melody",
      song: `bar meter 4/4 tempo 120bpm {
  lead: rest 1/4, G4 3/4
  pad: [C4 E4 A4] 1/1
}`,
      errors: ["3:15 A4 in pad sits above the melody note G4"],
    },
    {
      name: "a chord note close under the melody when the options ask for room",
      options: { within: 3 },
      song: `bar meter 4/4 tempo 120bpm {
  lead: rest 1/4, G4 3/4
  pad: [C4 E4] 1/1
}`,
      errors: ["3:12 E4 in pad sits just below the melody note G4"],
    },
  ],
});
