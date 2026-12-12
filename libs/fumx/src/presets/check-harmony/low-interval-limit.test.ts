import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { harmonyPlugin } from "./preset.ts";

/** @hime5 fumx.test.low-interval-limit.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.low-interval-limit.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.low-interval-limit.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.low-interval-limit.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.low-interval-limit.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.low-interval-limit.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.low-interval-limit.rule-cases */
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
  rule: "low-interval-limit",
  valid: [
    {
      name: "a minor 3rd on its limit C3",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [C3 Eb3] 1/1
}`,
    },
    {
      name: "a perfect 5th on its limit Bb1",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [Bb1 F2] 1/1
}`,
    },
    {
      name: "an octave in the lowest register",
      song: `bar meter 4/4 tempo 120bpm {
  bass: [C1 C2] 1/1
}`,
    },
    {
      name: "a major 3rd on its limit Bb2",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [Bb2 D3] 1/1
}`,
    },
    {
      name: "a minor 9th on its limit E2",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [E2 F3] 1/1
}`,
    },
  ],
  invalid: [
    {
      name: "a minor 3rd below C3",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [B2 D3] 1/1
}`,
      errors: ["2:12 3 semitones between B2 (pad) and D3 (pad) is below its limit C3"],
    },
    {
      name: "a perfect 5th below Bb1",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A1 E2] 1/1
}`,
      errors: ["2:12 7 semitones between A1 (pad) and E2 (pad) is below its limit Bb1"],
    },
    {
      name: "a major 3rd below Bb2",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A2 C#3] 1/1
}`,
      errors: ["2:12 4 semitones between A2 (pad) and C#3 (pad) is below its limit Bb2"],
    },
    {
      name: "a minor 9th below E2",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [Eb2 E3] 1/1
}`,
      errors: ["2:13 13 semitones between Eb2 (pad) and E3 (pad) is below its limit E2"],
    },
    {
      name: "a major 9th below Eb2",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [D2 E3] 1/1
}`,
      errors: ["2:12 14 semitones between D2 (pad) and E3 (pad) is below its limit Eb2"],
    },
    {
      name: "a bass and a part entering a major 2nd above it",
      song: `bar meter 4/4 tempo 120bpm {
  bass: C3 1/1
  pad: rest 1/2, D3 1/2
}`,
      errors: ["3:18 2 semitones between C3 (bass) and D3 (pad) is below its limit Eb3"],
    },
  ],
});
