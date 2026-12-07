import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

/**
 * Virtual file path every rule case song is linted under.
 * @hime5 fumx.test.rule-cases.path
 */
const PATH = "/song.fumx";

/**
 * Plugin namespace the rule under test is registered under.
 * @hime5 fumx.test.rule-cases.namespace
 */
const NAMESPACE = "under-test";

/**
 * Song header with an instrument and one track per role, prepended to every case body.
 * @hime5 fumx.test.rule-cases.header
 */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/**
 * Number of lines the shared header adds, subtracted so expected lines count from the case body.
 * @hime5 fumx.test.rule-cases.header-lines
 */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** A named song body, with optional rule options, to lint in a rule test. */
export interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** A rule case together with the findings it is expected to produce. */
export interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** The plugin and rule under test with the songs it must allow and those it must flag. */
export interface RuleCases {
  readonly plugin: Plugin;
  readonly rule: string;
  readonly valid: readonly RuleCase[];
  readonly invalid: readonly InvalidCase[];
}

/** Renders a diagnostic as a line, optional column and message relative to the case body. */
const located = (diagnostic: Diagnostic): string =>
  pipe(
    Option.fromUndefinedOr(diagnostic.column),
    Option.match({
      onNone: () => `${String(diagnostic.line - HEADER_LINES)} ${diagnostic.message}`,
      onSome: (column) =>
        `${String(diagnostic.line - HEADER_LINES)}:${String(column)} ${diagnostic.message}`,
    }),
  );

/** Turns off every other rule of the plugin so only the tested one reports. */
const othersOff = (cases: RuleCases): Readonly<Record<string, "off">> =>
  pipe(
    Rec.keys(cases.plugin.rules),
    Arr.map((name): readonly [string, "off"] => [`${NAMESPACE}/${name}`, "off"]),
    Rec.fromEntries,
  );

/** Config entry enabling the rule as a warning, with the case's options when given. */
const entryOf = (options: RuleOptions | undefined): RuleEntry =>
  pipe(
    Option.fromUndefinedOr(options),
    Option.match({
      onNone: (): RuleEntry => "warn",
      onSome: (some): RuleEntry => ["warn", some],
    }),
  );

/** Failure lintText can fail with. */
type LintError = Effect.Error<ReturnType<typeof lintText>>;

/** Lints one case song and returns its findings as located strings. */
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

/**
 * Registers one test per valid and invalid case, expecting no findings or exactly the listed ones.
 */
export const ruleCases = (cases: RuleCases): void => {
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

/**
 * Chord names mapped to a bass note and a pad voicing, used to write progressions in tests.
 * @hime5 fumx.test.rule-cases.chords
 */
const CHORDS: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["C", ["C2", "[C3 E3 G3]"]],
  ["Dm", ["D2", "[D3 F3 A3]"]],
  ["Dm7", ["D2", "[C3 F3 A3]"]],
  ["Em", ["E2", "[E3 G3 B3]"]],
  ["E", ["E2", "[E3 G#3 B3]"]],
  ["E7", ["E2", "[D3 G#3 B3]"]],
  ["F", ["F2", "[C3 F3 A3]"]],
  ["FM7", ["F2", "[E3 A3 C4]"]],
  ["G", ["G2", "[D3 G3 B3]"]],
  ["G7", ["G2", "[D3 F3 B3]"]],
  ["Am", ["A2", "[C3 E3 A3]"]],
  ["Am7", ["A2", "[C3 G3 E4]"]],
  ["Cm7", ["C2", "[Eb3 G3 Bb3]"]],
  ["F7", ["F2", "[Eb3 A3 C4]"]],
  ["BbM7", ["Bb1", "[D3 F3 A3]"]],
  ["GM7", ["G2", "[F#3 B3 D4]"]],
  ["A7", ["A2", "[G3 C#4 E4]"]],
  ["F#m7", ["F#2", "[E3 A3 C#4]"]],
  ["Bm7", ["B2", "[D3 F#3 A3]"]],
]);

/** Writes the bass and pad lines of one whole-note bar for a chord. */
const bodyOf = (name: string): string => {
  const [bass, pad] = CHORDS.get(name) ?? ["C2", "[C3 E3 G3]"];
  return `\n  bass: ${bass} 1/1\n  pad: ${pad} 1/1\n}`;
};

/** Writes a progression of chords as bars, setting meter and tempo on the first. */
export const chordBars = (names: readonly string[]): string =>
  pipe(
    names,
    Arr.map((name) => `bar {${bodyOf(name)}`),
    Arr.join("\n"),
    Str.replace("bar {", "bar meter 4/4 tempo 120bpm {"),
  );

/** Prepends the shared header to a song body. */
export const songText = (body: string): string => `${HEADER}${body}\n`;
