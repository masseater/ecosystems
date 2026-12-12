import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { popPlugin } from "./preset.ts";

/** @hime5 fumx.test.breath.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.breath.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.breath.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.breath.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.breath.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.breath.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.breath.rule-cases */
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

/** @hime5 fumx.test.breath.quarters */
const QUARTERS = "C4 1/4, D4 1/4, E4 1/4, F4 1/4";

const opening = (tempo: string, track = "lead", line = QUARTERS): string =>
  `bar meter 4/4 tempo ${tempo} {\n  ${track}: ${line}\n}`;

const bar = (track = "lead", line = QUARTERS): string => `bar {\n  ${track}: ${line}\n}`;

const song = (...bars: readonly string[]): string => Arr.join(bars, "\n");

/** @hime5 fumx.test.breath.fast-opening */
const FAST = opening("120bpm");

/** @hime5 fumx.test.breath.slow-opening */
const SLOW = opening("60bpm");

/** @hime5 fumx.test.breath.next-bar */
const NEXT = bar();

/** @hime5 fumx.test.breath.held-note */
const HELD = "C4 1/1";

/** @hime5 fumx.test.breath.tied-note */
const TIED = "C4 1/1 tie";

ruleCases({
  plugin: popPlugin,
  rule: "breath",
  valid: [
    {
      name: "exactly eight seconds of singing (four bars at 120 bpm)",
      song: song(FAST, NEXT, NEXT, NEXT),
    },
    {
      name: "a long line split by an eighth rest",
      song: song(
        FAST,
        NEXT,
        NEXT,
        bar("lead", "C4 1/4, D4 1/4, E4 1/4, rest 1/8, F4 1/8"),
        NEXT,
        NEXT,
        NEXT,
      ),
    },
    {
      name: "a held note in the harmony part",
      song: song(
        opening("120bpm", "pad", HELD),
        bar("pad", HELD),
        bar("pad", HELD),
        bar("pad", HELD),
        bar("pad", HELD),
        bar("pad", HELD),
      ),
    },
    {
      name: "two bars at 60 bpm",
      song: song(SLOW, NEXT),
    },
  ],
  invalid: [
    {
      name: "five bars without a rest at 120 bpm",
      song: song(FAST, NEXT, NEXT, NEXT, NEXT),
      errors: ["2:9 lead sings for 10.0 seconds without a rest"],
    },
    {
      name: "a sixteenth rest, too short to breathe at 120 bpm",
      song: song(FAST, NEXT, bar("lead", "C4 1/4, D4 1/4, E4 1/4, rest 1/16, F4 3/16"), NEXT, NEXT),
      errors: ["2:9 lead sings for 10.0 seconds without a rest"],
    },
    {
      name: "one note held for five bars",
      song: song(
        opening("120bpm", "lead", TIED),
        bar("lead", TIED),
        bar("lead", TIED),
        bar("lead", TIED),
        bar("lead", HELD),
      ),
      errors: ["2:9 lead sings for 10.0 seconds without a rest"],
    },
    {
      name: "three bars at 60 bpm",
      song: song(SLOW, NEXT, NEXT),
      errors: ["2:9 lead sings for 12.0 seconds without a rest"],
    },
    {
      name: "a limit lowered in the options",
      options: { seconds: 4 },
      song: song(FAST, NEXT, NEXT),
      errors: ["2:9 lead sings for 6.0 seconds without a rest"],
    },
  ],
});
