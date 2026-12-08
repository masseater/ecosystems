import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect } from "effect";

import { linesOf, song, titled } from "./lint.test.support.ts";

/**
 * Expected finding text for the lead note that is too high.
 * @hime5 fumx.test.suppressions.high
 */
const HIGH = "warn range/too-high lead is too high [Move it down an octave]";

/**
 * Expected too-high finding when the note sits on line 8 of the song.
 * @hime5 fumx.test.suppressions.at-8
 */
const AT_8 = `/song.fumx:8:9 ${HIGH}`;

/**
 * Expected too-high finding when one comment line above the song pushes the note to line 9.
 * @hime5 fumx.test.suppressions.at-9
 */
const AT_9 = `/song.fumx:9:9 ${HIGH}`;

/**
 * Expected too-high finding when two lines above push the note to line 10.
 * @hime5 fumx.test.suppressions.at-10
 */
const AT_10 = `/song.fumx:10:9 ${HIGH}`;

/**
 * Expected too-low finding for the low note on line 9.
 * @hime5 fumx.test.suppressions.low-at-9
 */
const LOW_AT_9 = "/song.fumx:9:17 warn range/too-low lead is too low";

/**
 * Bar line with one note above the allowed range, the finding every suppression targets.
 * @hime5 fumx.test.suppressions.note
 */
const NOTE = "  lead: D6 1/1";

/**
 * Bar line with one note too high and one too low, to check suppressions per rule.
 * @hime5 fumx.test.suppressions.both
 */
const BOTH = "  lead: D6 1/2, C2 1/2";

/** Suppression scenario: its name, the song text and the findings that should remain. */
interface Case {
  readonly name: string;
  readonly text: string;
  readonly found: readonly string[];
}

/** Builds a song whose offending note carries the comment on the same line. */
const onNote = (comment: string): string => song(`${NOTE} ${comment}`);

/** Builds a song with the comment lines placed just before the offending note. */
const beforeNote = (...comments: readonly string[]): string =>
  song(Arr.join([...comments, NOTE], "\n"));

/** Builds a song with comment lines above the song header. */
const atTop = (comments: readonly string[], body = NOTE): string =>
  `${Arr.join(comments, "\n")}\n${song(body)}`;

/**
 * Scenarios for fumx-ignore comments on the line of the finding, including rule lists, reasons and
 * comments that must not count.
 * @hime5 fumx.test.suppressions.same-line
 */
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

/**
 * Scenarios for fumx-ignore-next-line comments, which suppress only the line right after them.
 * @hime5 fumx.test.suppressions.next-line
 */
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

/**
 * Scenarios for fumx-ignore-file comments, which suppress the named rules in the whole file.
 * @hime5 fumx.test.suppressions.file
 */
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

/**
 * Scenarios for fumx-disable and fumx-enable comments, which suppress rules between them.
 * @hime5 fumx.test.suppressions.range
 */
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
