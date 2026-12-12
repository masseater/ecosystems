import { expect, it } from "@effect/vitest";
import { formatDiagnostic as format } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Option, Predicate, pipe } from "effect";

import { definePlugin, defineRule } from "#/check-songs/index.ts";
import type { LintConfig, Rule } from "#/check-songs/index.ts";
import type { LintError } from "#/errors.ts";

import { lintText } from "./run-lint.ts";

/** @hime5 fumx.test.suppressions.high-midi */
const HIGH_MIDI = 72;

/** @hime5 fumx.test.suppressions.low-midi */
const LOW_MIDI = 48;

/** @hime5 fumx.test.suppressions.path */
const PATH = "/song.fumx";

const maxOf = (options: Readonly<Record<string, unknown>>): number =>
  pipe(
    Option.fromUndefinedOr(options["max"]),
    Option.filter(Predicate.isNumber),
    Option.getOrElse(() => HIGH_MIDI),
  );

/** @hime5 fumx.test.suppressions.too-high */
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

/** @hime5 fumx.test.suppressions.too-low */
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

/** @hime5 fumx.test.suppressions.range */
const range = definePlugin({ rules: { "too-high": tooHigh, "too-low": tooLow } });

/** @hime5 fumx.test.suppressions.config */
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

const linesOf = (text: string): Effect.Effect<readonly string[], LintError> =>
  pipe(lintText({ path: PATH, text, config: CONFIG }), Effect.map(Arr.map(format)));

/** @hime5 fumx.test.suppressions.high */
const HIGH = "warn range/too-high lead is too high [Move it down an octave]";

/** @hime5 fumx.test.suppressions.at-8 */
const AT_8 = `/song.fumx:8:9 ${HIGH}`;

/** @hime5 fumx.test.suppressions.at-9 */
const AT_9 = `/song.fumx:9:9 ${HIGH}`;

/** @hime5 fumx.test.suppressions.at-10 */
const AT_10 = `/song.fumx:10:9 ${HIGH}`;

/** @hime5 fumx.test.suppressions.low-at-9 */
const LOW_AT_9 = "/song.fumx:9:17 warn range/too-low lead is too low";

/** @hime5 fumx.test.suppressions.note */
const NOTE = "  lead: D6 1/1";

/** @hime5 fumx.test.suppressions.both */
const BOTH = "  lead: D6 1/2, C2 1/2";

/** @hime5 fumx.test.suppressions.case */
interface Case {
  readonly name: string;
  readonly text: string;
  readonly found: readonly string[];
}

const onNote = (comment: string): string => song(`${NOTE} ${comment}`);

const beforeNote = (...comments: readonly string[]): string =>
  song(Arr.join([...comments, NOTE], "\n"));

const atTop = (comments: readonly string[], body = NOTE): string =>
  `${Arr.join(comments, "\n")}\n${song(body)}`;

/** @hime5 fumx.test.suppressions.same-line */
const SAME_LINE: readonly Case[] = [
  { name: "fumx-ignore without rule names", text: onNote("// fumx-ignore"), found: [] },
  {
    name: "fumx-ignore naming the rule",
    text: onNote("// fumx-ignore range/too-high"),
    found: [],
  },
  {
    name: "fumx-ignore naming only another rule",
    text: onNote("// fumx-ignore range/too-low"),
    found: [AT_8],
  },
  {
    name: "fumx-ignore with rules separated by a comma and a space",
    text: onNote("// fumx-ignore range/too-low, range/too-high"),
    found: [],
  },
  {
    name: "fumx-ignore with rules separated by a comma alone",
    text: onNote("// fumx-ignore range/too-low,range/too-high"),
    found: [],
  },
  {
    name: "fumx-ignore with names separated only by a space, which read as one name",
    text: onNote("// fumx-ignore range/too-low range/too-high"),
    found: [AT_8],
  },
  {
    name: "fumx-ignore with a reason",
    text: onNote("// fumx-ignore range/too-high -- the climax"),
    found: [],
  },
  {
    name: "fumx-ignore whose reason mentions a rule, which is not a rule name",
    text: onNote("// fumx-ignore -- range/too-low"),
    found: [],
  },
  {
    name: "fumx-ignore naming the rule only in its reason",
    text: onNote("// fumx-ignore range/too-low -- range/too-high"),
    found: [AT_8],
  },
  {
    name: "fumx-ignore with a reason after three dashes",
    text: onNote("// fumx-ignore range/too-high --- the climax"),
    found: [],
  },
  {
    name: "fumx-ignore with no space after the slashes",
    text: onNote("//fumx-ignore range/too-high"),
    found: [],
  },
  {
    name: "fumx-ignore in a block comment",
    text: onNote("/* fumx-ignore range/too-high */"),
    found: [],
  },
  {
    name: "fumx-ignore on the line before, which covers only its own line",
    text: beforeNote("  // fumx-ignore"),
    found: [AT_9],
  },
  { name: "text before the directive", text: onNote("// see fumx-ignore"), found: [AT_8] },
  {
    name: "a directive glued to a rule name",
    text: onNote("// fumx-ignorerange/too-high"),
    found: [AT_8],
  },
  {
    name: "a longer word that starts like a directive",
    text: onNote("// fumx-ignored"),
    found: [AT_8],
  },
  { name: "a directive in capitals", text: onNote("// FUMX-IGNORE"), found: [AT_8] },
  {
    name: "a directive inside a string",
    text: titled("// fumx-ignore-file")(NOTE),
    found: [AT_8],
  },
];

/** @hime5 fumx.test.suppressions.next-line */
const NEXT_LINE: readonly Case[] = [
  { name: "fumx-ignore-next-line", text: beforeNote("  // fumx-ignore-next-line"), found: [] },
  {
    name: "fumx-ignore-next-line naming only another rule",
    text: beforeNote("  // fumx-ignore-next-line range/too-low"),
    found: [AT_9],
  },
  {
    name: "fumx-ignore-next-line two lines above the note",
    text: beforeNote("  // fumx-ignore-next-line", ""),
    found: [AT_10],
  },
  {
    name: "fumx-ignore-next-line on the note's own line",
    text: onNote("// fumx-ignore-next-line"),
    found: [AT_8],
  },
  {
    name: "fumx-ignore-next-line in a block comment",
    text: beforeNote("  /* fumx-ignore-next-line range/too-high */"),
    found: [],
  },
  {
    name: "fumx-ignore-next-line with a reason",
    text: beforeNote("  // fumx-ignore-next-line range/too-high -- the climax"),
    found: [],
  },
];

/** @hime5 fumx.test.suppressions.file */
const FILE: readonly Case[] = [
  { name: "fumx-ignore-file", text: atTop(["// fumx-ignore-file"]), found: [] },
  {
    name: "fumx-ignore-file naming only another rule",
    text: atTop(["// fumx-ignore-file range/too-low"]),
    found: [AT_9],
  },
  {
    name: "fumx-ignore-file at the end of the file",
    text: `${song(NOTE)}// fumx-ignore-file range/too-high\n`,
    found: [],
  },
  {
    name: "fumx-ignore-file in a block comment",
    text: atTop(["/* fumx-ignore-file */"]),
    found: [],
  },
];

/** @hime5 fumx.test.suppressions.range-cases */
const RANGE: readonly Case[] = [
  { name: "fumx-disable without rule names", text: atTop(["// fumx-disable"]), found: [] },
  {
    name: "fumx-disable naming the rule",
    text: atTop(["// fumx-disable range/too-high"]),
    found: [],
  },
  {
    name: "fumx-disable naming only another rule",
    text: atTop(["// fumx-disable range/too-low"]),
    found: [AT_9],
  },
  {
    name: "fumx-disable after the note",
    text: song(`${NOTE}\n  // fumx-disable`),
    found: [AT_8],
  },
  {
    name: "fumx-disable after the note on the same line",
    text: onNote("// fumx-disable"),
    found: [AT_8],
  },
  {
    name: "fumx-enable naming the rule",
    text: atTop(["// fumx-disable range/too-high", "// fumx-enable range/too-high"]),
    found: [AT_10],
  },
  {
    name: "fumx-enable without rule names after a named fumx-disable",
    text: atTop(["// fumx-disable range/too-high", "// fumx-enable"]),
    found: [AT_10],
  },
  {
    name: "fumx-enable of one rule after fumx-disable of every rule",
    text: atTop(["// fumx-disable", "// fumx-enable range/too-high"], BOTH),
    found: [`/song.fumx:10:9 ${HIGH}`],
  },
  {
    name: "fumx-enable without an fumx-disable",
    text: atTop(["// fumx-enable"]),
    found: [AT_9],
  },
  {
    name: "fumx-disable again after an fumx-enable",
    text: atTop(["// fumx-disable", "// fumx-enable", "// fumx-disable range/too-high"]),
    found: [],
  },
  {
    name: "fumx-disable in a block comment",
    text: atTop(["/* fumx-disable range/too-high */"]),
    found: [],
  },
  {
    name: "fumx-disable with a reason",
    text: atTop(["// fumx-disable range/too-high -- the chorus jumps on purpose"]),
    found: [],
  },
  {
    name: "fumx-disable of one rule, which leaves the other rules on",
    text: atTop(["// fumx-disable range/too-high"], BOTH),
    found: [LOW_AT_9],
  },
];

for (const testCase of [...SAME_LINE, ...NEXT_LINE, ...FILE, ...RANGE]) {
  it.effect(`follows ${testCase.name}`, () =>
    Effect.map(linesOf(testCase.text), (found) => {
      expect(found).toStrictEqual(testCase.found);
    }),
  );
}
