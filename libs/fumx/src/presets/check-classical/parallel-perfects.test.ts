import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Diagnostic, Plugin, RuleEntry, RuleOptions } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { classicalPlugin } from "./preset.ts";

/** @hime5 fumx.test.parallel-perfects.path */
const PATH = "/song.fumx";

/** @hime5 fumx.test.parallel-perfects.namespace */
const NAMESPACE = "under-test";

/** @hime5 fumx.test.parallel-perfects.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.parallel-perfects.header-lines */
const HEADER_LINES = pipe(
  HEADER,
  Str.split(""),
  Arr.filter((char) => char === "\n"),
  Arr.length,
);

/** @hime5 fumx.test.parallel-perfects.rule-case */
interface RuleCase {
  readonly name: string;
  readonly song: string;
  readonly options?: RuleOptions;
}

/** @hime5 fumx.test.parallel-perfects.invalid-case */
interface InvalidCase extends RuleCase {
  readonly errors: readonly string[];
}

/** @hime5 fumx.test.parallel-perfects.rule-cases */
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
  rule: "parallel-perfects",
  valid: [
    {
      name: "contrary motion into a fifth",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, A4 1/2
  bass: C3 1/2, D2 1/2
}`,
    },
    {
      name: "oblique motion between two fifths",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, G4 1/2
  bass: C3 1/2, C2 1/2
}`,
    },
    {
      name: "a fifth followed by a sixth",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, B4 1/2
  bass: C3 1/2, D3 1/2
}`,
    },
    {
      name: "a repeated chord",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, G4 1/2
  bass: C3 1/2, C3 1/2
}`,
    },
    {
      name: "parallel thirds",
      song: `bar meter 4/4 tempo 120bpm {
  lead: E4 1/4, F4 1/4, G4 1/4, A4 1/4
  bass: C3 1/4, D3 1/4, E3 1/4, F3 1/4
}`,
    },
  ],
  invalid: [
    {
      name: "parallel fifths moving up",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, A4 1/2
  bass: C3 1/2, D3 1/2
}`,
      errors: ["2:17 Parallel fifths: G4/C3 to A4/D3 between lead and bass"],
    },
    {
      name: "parallel octaves moving down",
      song: `bar meter 4/4 tempo 120bpm {
  lead: D5 1/2, C5 1/2
  bass: D3 1/2, C3 1/2
}`,
      errors: ["2:17 Parallel octaves: D5/D3 to C5/C3 between lead and bass"],
    },
    {
      name: "parallel twelfths, which are compound fifths",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G5 1/2, A5 1/2
  bass: C3 1/2, D3 1/2
}`,
      errors: ["2:17 Parallel fifths: G5/C3 to A5/D3 between lead and bass"],
    },
    {
      name: "parallel fifths named as written",
      song: `bar meter 4/4 tempo 120bpm {
  lead: F#4 1/2, G#4 1/2
  bass: B2 1/2, C#3 1/2
}`,
      errors: ["2:18 Parallel fifths: F#4/B2 to G#4/C#3 between lead and bass"],
    },
    {
      name: "parallel fifths across the bar line",
      song: `bar meter 4/4 tempo 120bpm {
  lead: G4 1/1
  bass: C3 1/1
}
bar {
  lead: F4 1/1
  bass: Bb2 1/1
}`,
      errors: ["6:9 Parallel fifths: G4/C3 to F4/Bb2 between lead and bass"],
    },
  ],
});
