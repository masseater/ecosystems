import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { classicalPlugin } from "./preset.ts";

/** @hime5 fumx.test.unresolved-dissonance.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.unresolved-dissonance.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.unresolved-dissonance.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.unresolved-dissonance.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.unresolved-dissonance.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.unresolved-dissonance.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.unresolved-dissonance.rule-cases */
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
  plugin: classicalPlugin,
  rule: "unresolved-dissonance",
  valid: [
    {
      name: "consonances on the strong beats",
      song: `bar meter 4/4 tempo 120bpm {
  lead: E4 1/2, G4 1/2
  bass: C3 1/1
}`,
    },
    {
      name: "a passing dissonance on a weak beat",
      song: `bar meter 4/4 tempo 120bpm {
  lead: E4 1/4, F4 1/4, G4 1/2
  bass: C3 1/1
}`,
    },
    {
      name: "a 4-3 suspension that resolves down by a half step",
      song: `bar meter 4/4 tempo 120bpm {
  lead: F4 1/2, E4 1/2
  bass: C3 1/1
}`,
    },
    {
      name: "a 9-8 suspension that resolves down by a whole step",
      song: `bar meter 4/4 tempo 120bpm {
  lead: D5 1/2, C5 1/2
  bass: C3 1/1
}`,
    },
    {
      name: "a dissonance on the third beat of 3/4, which is weak",
      song: `bar meter 3/4 tempo 120bpm {
  lead: E4 1/4, G4 1/4, F4 1/4
  bass: C3 3/4
}
bar {
  lead: E4 3/4
  bass: C3 3/4
}`,
    },
  ],
  invalid: [
    {
      name: "a fourth on the downbeat that leaps away",
      song: `bar meter 4/4 tempo 120bpm {
  lead: F4 1/2, A4 1/2
  bass: C3 1/1
}`,
      errors: ["2:9 F4 in lead is dissonant against the bass and does not step down"],
    },
    {
      name: "a seventh on the third beat that moves up",
      song: `bar meter 4/4 tempo 120bpm {
  lead: E4 1/2, B4 1/4, C5 1/4
  bass: C3 1/1
}`,
      errors: ["2:17 B4 in lead is dissonant against the bass and does not step down"],
    },
    {
      name: "a dissonance named as written",
      song: `bar meter 4/4 tempo 120bpm {
  lead: F#4 1/2, A#4 1/2
  bass: C#3 1/1
}`,
      errors: ["2:9 F#4 in lead is dissonant against the bass and does not step down"],
    },
    {
      name: "a dissonance as the last note",
      song: `bar meter 4/4 tempo 120bpm {
  lead: E4 1/2, D4 1/2
  bass: C3 1/1
}`,
      errors: ["2:17 D4 in lead is dissonant against the bass and does not step down"],
    },
  ],
});
