import { Array as Arr, Number as Num, Option, Record as Rec, pipe } from "effect";

import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { progressionOf } from "#/presets/degrees.ts";
import type { Step } from "#/presets/degrees.ts";
import { numberOption } from "#/presets/options.ts";
import { longestContext } from "#/presets/style-table.ts";
import type { Context, StyleTable } from "#/presets/style-table.ts";
import { reporterOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/**
 * Fraction of a context's continuations below which a chord change counts as rare when the rule has
 * no share option.
 * @hime5 fumx.rare-transition.default-share
 */
const DEFAULT_SHARE = 0.03;

/**
 * Fewest times a preceding progression must appear in the style table before it is trusted to judge
 * what follows, when no seen option is given.
 * @hime5 fumx.rare-transition.default-seen
 */
const DEFAULT_SEEN = 8;

/**
 * Multiplier turning a ratio into the whole percentage shown in findings.
 * @hime5 fumx.rare-transition.percent
 */
const PERCENT = 100;

/**
 * How many of the style's most common next chords a finding lists as alternatives.
 * @hime5 fumx.rare-transition.suggestions
 */
const SUGGESTIONS = 3;

/**
 * Steps skipped at the start of a progression, since the opening chord has nothing before it to
 * judge against.
 * @hime5 fumx.rare-transition.first
 */
const FIRST = 1;

/**
 * Count used for a chord the style table never saw after the context.
 * @hime5 fumx.rare-transition.never
 */
const NEVER = 0;

/** Reads the rarity threshold from the rule options, falling back to the default share. */
const minShare = numberOption({ key: "share", fallback: DEFAULT_SHARE });

/**
 * Reads from the rule options how often a context must have been seen before it is used, falling
 * back to the default.
 */
const minSeen = numberOption({ key: "seen", fallback: DEFAULT_SEEN });

/** Formats how often a continuation occurs within a context as a rounded percentage. */
const percentOf = (count: number, total: number): string =>
  `${String(Math.round((count / total) * PERCENT))}%`;

/**
 * Lists the chords the style most often plays next in a context, with their percentages, for the
 * finding's detail.
 */
const suggestionsOf = (context: Context): string =>
  pipe(
    Rec.toEntries(context.next),
    Arr.sortWith(([, count]) => -count, Num.Order),
    Arr.take(SUGGESTIONS),
    Arr.map(([token, count]) => `${token} (${percentOf(count, context.total)})`),
    Arr.join(", "),
  );

/** Thresholds deciding when a chord change is reported as unusual for the style. */
interface Limits {
  readonly share: number;
  readonly seen: number;
}

/**
 * Reports the chord at one position when the style table rarely follows the longest known preceding
 * context with it.
 */
const checkStep =
  (report: Reporter, table: StyleTable, { share, seen }: Limits) =>
  (steps: readonly Step[], index: number): void => {
    const before = Arr.take(steps, index);
    for (const step of Option.toArray(Arr.get(steps, index))) {
      for (const context of Option.toArray(longestContext({ table, seen })(before))) {
        const count = Option.getOrElse(Rec.get(context.next, step.token), () => NEVER);
        if (count / context.total < share) {
          report(`${String(step.line)}:${step.token}:${String(index)}`, {
            line: step.line,
            column: step.column,
            message: `${context.words} → ${step.token} is rare in ${table.name} (${percentOf(count, context.total)})`,
            detail: `${table.name} usually goes to ${suggestionsOf(context)}`,
          });
        }
      }
    }
  };

/**
 * Builds a song rule that flags chord changes a given musical style seldom makes, suggesting what
 * it usually plays instead.
 */
export const rareTransitionOf = (table: StyleTable): Rule =>
  defineRule({
    meta: { description: `Chord changes follow what ${table.name} usually does next` },
    check: (context) => {
      const steps = progressionOf(context.soundings)(context.song);
      const check = checkStep(reporterOf(context), table, {
        share: minShare(context.options),
        seen: minSeen(context.options),
      });
      const indices = Arr.makeBy(steps.length, (at) => at);
      for (const index of Arr.drop(indices, FIRST)) {
        check(steps, index);
      }
    },
  });
