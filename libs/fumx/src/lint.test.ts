import { expect, it } from "@effect/vitest";
import { NotUtf8Error, formatDiagnostic as format } from "@r_masseater/lint-host";
import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { definePlugin, defineRule } from "#/check-songs/index.ts";
import type { LintConfig, Rule } from "#/check-songs/index.ts";
import { LintError } from "#/errors.ts";

import { lint, lintText } from "./run-lint.ts";
import { lintSection, songPathspecs } from "./section.ts";

/** @hime5 fumx.test.lint.high-midi */
const HIGH_MIDI = 72;

/** @hime5 fumx.test.lint.low-midi */
const LOW_MIDI = 48;

/** @hime5 fumx.test.lint.path */
const PATH = "/song.fumx";

const maxOf = (options: Readonly<Record<string, unknown>>): number =>
  pipe(
    Option.fromUndefinedOr(options["max"]),
    Option.filter(Predicate.isNumber),
    Option.getOrElse(() => HIGH_MIDI),
  );

/** @hime5 fumx.test.lint.too-high */
const tooHigh: Rule = defineRule({
  meta: { description: "Notes stay at or below C5 unless max says otherwise" },
  check: (context) => {
    for (const sounding of context.soundings) {
      if (sounding.midi > maxOf(context.options)) {
        context.report({
          line: sounding.line,
          column: sounding.column,
          message: `${sounding.track} is too high`,
          detail: "Move it down an octave",
        });
      }
    }
  },
});

/** @hime5 fumx.test.lint.too-low */
const tooLow: Rule = defineRule({
  meta: { description: "Notes stay at or above C3" },
  check: (context) => {
    for (const sounding of context.soundings) {
      if (sounding.midi < LOW_MIDI) {
        context.report({
          line: sounding.line,
          column: sounding.column,
          message: `${sounding.track} is too low`,
        });
      }
    }
  },
});

/** @hime5 fumx.test.lint.bars */
const bars: Rule = defineRule({
  meta: { description: "Reports the number of bars on the first line" },
  check: (context) => {
    context.report({ line: 1, message: `${String(context.song.bars.length)} bars` });
  },
});

/** @hime5 fumx.test.lint.broken */
const brokenRule: Rule = defineRule({
  meta: { description: "Throws" },
  check: () => {
    throw new Error("boom");
  },
});

/** @hime5 fumx.test.lint.range */
const range = definePlugin({ rules: { "too-high": tooHigh, "too-low": tooLow } });

/** @hime5 fumx.test.lint.extra */
const extra = definePlugin({ rules: { bars, broken: brokenRule } });

/** @hime5 fumx.test.lint.config */
const CONFIG: LintConfig = {
  plugins: { range },
  rules: { "range/too-high": "warn", "range/too-low": "warn" },
};

const titled =
  (title: string) =>
  (body: string): string =>
    `song "${title}"

instrument lead sample "lead.flac" root C4

track lead instrument lead role melody

bar meter 4/4 tempo 120bpm {
${body}
}
`;

const song = titled("test");

const linesWith =
  (config: LintConfig) =>
  (text: string): Effect.Effect<readonly string[], LintError> =>
    pipe(lintText({ path: PATH, text, config }), Effect.map(Arr.map(format)));

const linesOf = linesWith(CONFIG);

/** @hime5 fumx.test.lint.too-high-message */
const HIGH = "lead is too high [Move it down an octave]";

it.effect("reports what a rule finds with the configured severity and position", () =>
  Effect.gen(function* severity() {
    const found = yield* linesOf(song("  lead: C4 1/2, D6 1/2"));

    expect(found).toStrictEqual([`/song.fumx:8:17 warn range/too-high ${HIGH}`]);
  }),
);

it.effect("turns a rule on as an error when the config does not name it", () =>
  Effect.gen(function* fallback() {
    const found = yield* linesWith({ plugins: { range } })(song("  lead: D6 1/1"));

    expect(found).toStrictEqual([`/song.fumx:8:9 error range/too-high ${HIGH}`]);
  }),
);

/** @hime5 fumx.test.lint.settings-cases */
const SETTINGS: readonly (readonly [string, LintConfig, readonly string[]])[] = [
  [
    "a severity in a tuple",
    { plugins: { range }, rules: { "range/too-high": ["warn"], "range/too-low": "off" } },
    [`/song.fumx:8:9 warn range/too-high ${HIGH}`],
  ],
  [
    "options that let the note through",
    {
      plugins: { range },
      rules: { "range/too-high": ["error", { max: 90 }], "range/too-low": "off" },
    },
    [],
  ],
  [
    "options that still catch the note",
    {
      plugins: { range },
      rules: { "range/too-high": ["error", { max: 80 }], "range/too-low": "off" },
    },
    [`/song.fumx:8:9 error range/too-high ${HIGH}`],
  ],
  [
    "a later severity that keeps the options set before it",
    {
      extends: [{ plugins: { range }, rules: { "range/too-high": ["warn", { max: 90 }] } }],
      rules: { "range/too-high": "error", "range/too-low": "off" },
    },
    [],
  ],
  [
    "later options that replace the earlier ones",
    {
      extends: [{ plugins: { range }, rules: { "range/too-high": ["warn", { max: 90 }] } }],
      rules: { "range/too-high": ["error", { max: 80 }], "range/too-low": "off" },
    },
    [`/song.fumx:8:9 error range/too-high ${HIGH}`],
  ],
  [
    "a later extended config over an earlier one",
    {
      extends: [CONFIG, { rules: { "range/too-high": "error" } }],
    },
    [`/song.fumx:8:9 error range/too-high ${HIGH}`],
  ],
  [
    "the config's own rules over every extended config",
    {
      extends: [CONFIG, { rules: { "range/too-high": "error" } }],
      rules: { "range/too-high": "off" },
    },
    [],
  ],
];

for (const [name, config, expected] of SETTINGS) {
  it.effect(`follows ${name}`, () =>
    Effect.map(linesWith(config)(song("  lead: D6 1/1")), (found) => {
      expect(found).toStrictEqual(expected);
    }),
  );
}

it.effect("does not run a rule that is off", () =>
  Effect.gen(function* off() {
    const config: LintConfig = {
      extends: [CONFIG],
      plugins: { extra },
      rules: { "extra/broken": "off", "extra/bars": "off" },
    };
    const found = yield* linesWith(config)(song("  lead: C4 1/1"));

    expect(found).toStrictEqual([]);
  }),
);

it.effect("fails with the rule's name when a rule throws", () =>
  Effect.gen(function* broken() {
    const config: LintConfig = { plugins: { extra }, rules: { "extra/bars": "off" } };
    const failure = yield* Effect.flip(linesWith(config)(song("  lead: C4 1/1")));

    expect(failure).toBeInstanceOf(LintError);
    expect(failure.message).toBe("extra/broken failed: Error: boom");
  }),
);

it.effect("sorts what every rule finds by line and then column", () =>
  Effect.gen(function* sorted() {
    const config: LintConfig = {
      extends: [CONFIG],
      plugins: { extra },
      rules: { "extra/broken": "off", "extra/bars": "warn" },
    };
    const found = yield* linesWith(config)(song("  lead: C2 1/2, D6 1/2"));

    expect(found).toStrictEqual([
      "/song.fumx:1 warn extra/bars 1 bars",
      "/song.fumx:8:9 warn range/too-low lead is too low",
      `/song.fumx:8:17 warn range/too-high ${HIGH}`,
    ]);
  }),
);

it.effect("fails when a rule names a plugin that is not configured", () =>
  Effect.gen(function* unknownPlugin() {
    const failure = yield* Effect.flip(linesWith({ rules: { "x/y": "warn" } })(song("")));

    expect(failure.message).toBe("rules name plugins that are not configured: x");
  }),
);

it.effect("fails when a rule names a rule its plugin does not have", () =>
  Effect.gen(function* unknownRule() {
    const failure = yield* Effect.flip(
      linesWith({ plugins: { range }, rules: { "range/nope": "warn" } })(song("")),
    );

    expect(failure.message).toBe("rules name rules that their plugins do not have: range/nope");
  }),
);

const isParseError = Str.includes(" error fumx/parse ");

const onLine8 = Str.startsWith("/song.fumx:8:");

it.effect("reports a file that does not parse at the problem and runs no rule on it", () =>
  Effect.gen(function* parse() {
    const found = yield* linesOf(song("  lead: D6 1/1, H4"));

    expect(Arr.isReadonlyArrayNonEmpty(found)).toBe(true);
    expect(pipe(found, Arr.every(isParseError))).toBe(true);
    expect(pipe(found, Arr.every(onLine8))).toBe(true);
  }),
);

/** @hime5 fumx.test.lint.files */
const FILES: Readonly<Record<string, string>> = {
  "/repo/a.fumx": song("  lead: D6 1/1"),
  "/repo/songs/b.fumx": song("  lead: C4 1/2, D6 1/2"),
};

/** @hime5 fumx.test.lint.not-utf8-path */
const NOT_UTF8 = "/repo/bytes.fumx";

const readFile = (path: string): Effect.Effect<string, LintError | NotUtf8Error> => {
  if (path === NOT_UTF8) {
    return Effect.fail(NotUtf8Error.make({ path }));
  }
  return Effect.fromOption(Rec.get(FILES, path)).pipe(
    Effect.mapError(() => LintError.make({ message: `could not read ${path}` })),
  );
};

const formattedIn = (files: readonly string[]): Effect.Effect<readonly string[], LintError> =>
  pipe(lint({ root: "/repo", files, read: readFile, config: CONFIG }), Effect.map(Arr.map(format)));

it.effect("lints files under a root and names each by its path from the root", () =>
  Effect.gen(function* files() {
    const found = yield* formattedIn(["songs/b.fumx", "a.fumx"]);

    expect(found).toStrictEqual([
      `a.fumx:8:9 warn range/too-high ${HIGH}`,
      `songs/b.fumx:8:17 warn range/too-high ${HIGH}`,
    ]);
  }),
);

it.effect("reports a file it cannot read as a parse error", () =>
  Effect.gen(function* missing() {
    const found = yield* formattedIn(["gone.fumx"]);

    expect(found).toStrictEqual(["gone.fumx:1:1 error fumx/parse ファイルを読めません"]);
  }),
);

it.effect("reports a file that is not UTF-8 and lints the rest", () =>
  Effect.gen(function* notUtf8() {
    const found = yield* formattedIn(["bytes.fumx", "a.fumx"]);

    expect(found).toStrictEqual([
      `a.fumx:8:9 warn range/too-high ${HIGH}`,
      "bytes.fumx:1:1 error utf8 The file is not valid UTF-8, so fumx lint cannot read it",
    ]);
  }),
);

it("reads the lint key of the fumx section of the Vite config with its extended configs merged", () => {
  expect(lintSection({})).toStrictEqual({});
  expect(
    lintSection({ fumx: { lint: { extends: [CONFIG], ignores: ["drafts/**"] } } }),
  ).toStrictEqual({
    plugins: { range },
    rules: { "range/too-high": "warn", "range/too-low": "warn" },
    ignores: ["drafts/**"],
  });
});

it("lists the songs git should find without the ignored ones", () => {
  expect(songPathspecs({ config: { ignores: ["drafts/**"] } })).toStrictEqual([
    "*.fumx",
    ":(glob,exclude)drafts/**",
  ]);
  expect(songPathspecs({ config: {}, patterns: ["songs/"] })).toStrictEqual(["songs/"]);
});
