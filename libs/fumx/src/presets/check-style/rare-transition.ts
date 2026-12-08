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

/** @hime5 fumx.rare-transition.default-share Fraction of a context's continuations below which a chord change counts as rare when the rule has no share option. */
const DEFAULT_SHARE = 0.03;

/** @hime5 fumx.rare-transition.default-seen Fewest times a preceding progression must appear in the style table before it is trusted to judge what follows, when no seen option is given. */
const DEFAULT_SEEN = 8;

/** @hime5 fumx.rare-transition.percent Multiplier turning a ratio into the whole percentage shown in findings. */
const PERCENT = 100;

/** @hime5 fumx.rare-transition.suggestions How many of the style's most common next chords a finding lists as alternatives. */
const SUGGESTIONS = 3;

/** @hime5 fumx.rare-transition.first Steps skipped at the start of a progression, since the opening chord has nothing before it to judge against. */
const FIRST = 1;

/** @hime5 fumx.rare-transition.never Count used for a chord the style table never saw after the context. */
const NEVER = 0;

const minShare = numberOption({ key: "share", fallback: DEFAULT_SHARE });

const minSeen = numberOption({ key: "seen", fallback: DEFAULT_SEEN });

const percentOf = (count: number, total: number): string =>
  `${String(Math.round((count / total) * PERCENT))}%`;

const suggestionsOf = (context: Context): string =>
  pipe(
    Rec.toEntries(context.next),
    Arr.sortWith(([, count]) => -count, Num.Order),
    Arr.take(SUGGESTIONS),
    Arr.map(([token, count]) => `${token} (${percentOf(count, context.total)})`),
    Arr.join(", "),
  );

interface Limits {
  readonly share: number;
  readonly seen: number;
}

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
