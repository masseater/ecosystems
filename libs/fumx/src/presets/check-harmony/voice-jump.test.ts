import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { harmonyPlugin } from "./preset.ts";

/** @hime5 fumx.test.voice-jump.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.voice-jump.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.voice-jump.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.voice-jump.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.voice-jump.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.voice-jump.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.voice-jump.rule-cases */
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
  rule: "voice-jump",
  valid: [
    {
      name: "I to IV keeping the shared note",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C4 E4 G4] 1/1
}
bar {
  pad: [C4 F4 A4] 1/1
}`,
    },
    {
      name: "a chord moving up a step in every voice",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C4 E4 G4] 1/1
}
bar {
  pad: [D4 F4 A4] 1/1
}`,
    },
    {
      name: "a new voicing after two bars of rest",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C3 E3 G3] 1/1
}
bar {
  pad: rest 1/1
}
bar {
  pad: rest 1/1
}
bar {
  pad: [C5 E5 G5] 1/1
}`,
    },
    {
      name: "two-note shapes",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C3 G3] 1/1
}
bar {
  pad: [C5 G5] 1/1
}`,
    },
  ],
  invalid: [
    {
      name: "the same chord an octave higher",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C3 E3 G3] 1/1
}
bar {
  pad: [C4 E4 G4] 1/1
}`,
      errors: ["5:9 3 voices of pad leap more than 4 semitones into the next chord"],
    },
    {
      name: "the same chord an octave higher with a wider limit",
      options: { max: 7 },
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C3 E3 G3] 1/1
}
bar {
  pad: [C4 E4 G4] 1/1
}`,
      errors: ["5:9 3 voices of pad leap more than 7 semitones into the next chord"],
    },
  ],
});
