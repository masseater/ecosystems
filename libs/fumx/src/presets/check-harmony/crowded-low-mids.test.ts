import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { harmonyPlugin } from "./preset.ts";

/** @hime5 fumx.test.crowded-low-mids.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.crowded-low-mids.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.crowded-low-mids.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.crowded-low-mids.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.crowded-low-mids.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.crowded-low-mids.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.crowded-low-mids.rule-cases */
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
  rule: "crowded-low-mids",
  valid: [
    {
      name: "three notes between A2 and B3",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A2 C3 E3] 1/1
}`,
    },
    {
      name: "a fourth note at C4, above the low mids",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A2 C3 E3 C4] 1/1
}`,
    },
    {
      name: "a bass below E2 under three notes",
      song: `bar meter 4/4 tempo 120bpm {
  bass: A1 1/1
  pad: [A2 C3 E3] 1/1
}`,
    },
    {
      name: "four notes when the options allow four",
      options: { max: 4 },
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A2 C3 E3 G3] 1/1
}`,
    },
  ],
  invalid: [
    {
      name: "four notes of one chord between A2 and B3",
      song: `bar meter 4/4 tempo 120bpm {
  pad: [A2 C3 E3 G3] 1/1
}`,
      errors: ["2:9 4 notes crowd the low mids in bar 1: A2, C3, E3, G3"],
    },
    {
      name: "a bass from E2 up with three notes above it",
      song: `bar meter 4/4 tempo 120bpm {
  bass: E2 1/1
  pad: [A2 C#3 E3] 1/1
}`,
      errors: ["2:9 4 notes crowd the low mids in bar 1: E2, A2, C#3, E3"],
    },
  ],
});
