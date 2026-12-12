import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { progressionsPlugin } from "./preset.ts";

/** @hime5 fumx.test.named.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.named.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.named.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.named.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.named.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.named.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.named.rule-cases */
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

/** @hime5 fumx.test.named.chords */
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

const bodyOf = (name: string): string => {
  const [bass, pad] = CHORDS.get(name) ?? ["C2", "[C3 E3 G3]"];
  return `\n  bass: ${bass} 1/1\n  pad: ${pad} 1/1\n}`;
};

const barsOf = (names: readonly string[]): string =>
  pipe(
    names,
    Arr.map((name) => `bar {${bodyOf(name)}`),
    Arr.join("\n"),
    Str.replace("bar {", "bar meter 4/4 tempo 120bpm {"),
  );

ruleCases({
  plugin: progressionsPlugin,
  rule: "named",
  valid: [
    { name: "a plain I–IV–V–I", song: barsOf(["C", "F", "G", "C"]) },
    { name: "one chord held", song: barsOf(["C", "C", "C", "C"]) },
  ],
  invalid: [
    {
      name: "王道進行 in C",
      song: barsOf(["F", "G", "Em", "Am"]),
      errors: ["2:9 王道進行 (IV–V–IIIm–VIm) starts in bar 1"],
    },
    {
      name: "王道進行 with sevenths in D",
      song: barsOf(["GM7", "A7", "F#m7", "Bm7"]),
      errors: ["2:9 王道進行 (IV–V–IIIm–VIm) starts in bar 1"],
    },
    {
      name: "丸サ進行 in C",
      song: barsOf(["FM7", "E7", "Am7", "FM7", "E7", "Am7"]),
      errors: [
        "2:9 丸サ進行 (Just the Two of Us) (IVM7–III7–VIm7) starts in bar 1",
        "14:9 丸サ進行 (Just the Two of Us) (IVM7–III7–VIm7) starts in bar 4",
      ],
    },
    {
      name: "小室進行 in A minor",
      song: barsOf(["Am", "F", "G", "C"]),
      errors: ["2:9 小室進行 (VIm–IV–V–I) starts in bar 1"],
    },
    {
      name: "ii–V–I in Bb",
      song: barsOf(["Cm7", "F7", "BbM7", "BbM7"]),
      errors: ["2:9 ii–V–I (IIm–V–I) starts in bar 1"],
    },
    {
      name: "the Andalusian cadence in A minor",
      song: barsOf(["Am", "G", "F", "E"]),
      errors: ["2:9 Andalusian cadence (VIm–V–IV–III) starts in bar 1"],
    },
    {
      name: "a progression that starts halfway through a bar, at that chord",
      song: `bar meter 4/4 tempo 120bpm {
  bass: C2 1/2, D2 1/2
  pad: [C3 E3 G3] 1/2, [C3 F3 A3] 1/2
}
bar {
  bass: G2 1/1
  pad: [D3 F3 B3] 1/1
}
bar {
  bass: C2 1/1
  pad: [C3 E3 G3] 1/1
}`,
      errors: ["2:17 ii–V–I (IIm–V–I) starts in bar 1"],
    },
  ],
});
