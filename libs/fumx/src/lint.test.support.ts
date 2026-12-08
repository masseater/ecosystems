import { formatDiagnostic as format } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Option, Predicate, pipe } from "effect";

import { definePlugin, defineRule } from "#/check-songs/index.ts";
import type { LintConfig, Rule } from "#/check-songs/index.ts";
import type { LintError } from "#/errors.ts";

import { lintText } from "./run-lint.ts";

/** @hime5 fumx.test.lint.high */
const HIGH = 72;

/** @hime5 fumx.test.lint.low */
const LOW = 48;

/** @hime5 fumx.test.lint.path */
export const PATH = "/song.fumx";

const maxOf = (options: Readonly<Record<string, unknown>>): number =>
  pipe(
    Option.fromUndefinedOr(options["max"]),
    Option.filter(Predicate.isNumber),
    Option.getOrElse(() => HIGH),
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
      if (sounding.midi < LOW) {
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
const broken: Rule = defineRule({
  meta: { description: "Throws" },
  check: () => {
    throw new Error("boom");
  },
});

/** @hime5 fumx.test.lint.range */
export const range = definePlugin({ rules: { "too-high": tooHigh, "too-low": tooLow } });

/** @hime5 fumx.test.lint.extra */
export const extra = definePlugin({ rules: { bars, broken } });

/** @hime5 fumx.test.lint.config */
export const CONFIG: LintConfig = {
  plugins: { range },
  rules: { "range/too-high": "warn", "range/too-low": "warn" },
};

export const titled =
  (title: string) =>
  (body: string): string =>
    `song "${title}"

instrument lead sample "lead.flac" root C4

track lead instrument lead role melody

bar meter 4/4 tempo 120bpm {
${body}
}
`;

export const song = titled("test");

export const linesWith =
  (config: LintConfig) =>
  (text: string): Effect.Effect<readonly string[], LintError> =>
    pipe(lintText({ path: PATH, text, config }), Effect.map(Arr.map(format)));

export const linesOf = linesWith(CONFIG);
