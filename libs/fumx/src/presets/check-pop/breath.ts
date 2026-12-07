import { Array as Arr, Number as Num, Option, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { numberOption } from "#/presets/options.ts";
import { clockOf } from "#/presets/time.ts";
import { MELODIC, hasRole, reporterOf, topLineOf, tracksOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/**
 * Longest stretch a singer is expected to hold a phrase before needing air, used when the song sets
 * no limit of its own.
 * @hime5 fumx.breath.default-seconds
 */
const DEFAULT_SECONDS = 8;

/**
 * Shortest gap, in seconds, that counts as a breath between two sung notes unless the rule options
 * give another.
 * @hime5 fumx.breath.default-rest
 */
const DEFAULT_REST = 0.15;

/**
 * Decimal places shown for the phrase length in the reported message.
 * @hime5 fumx.breath.message-digits
 */
const DIGITS = 1;

/**
 * How many trailing phrases are dropped when the newest phrase is replaced with its extended copy.
 * @hime5 fumx.breath.last-phrase-count
 */
const LAST = 1;

/** Reads the configured phrase length limit from the rule options, falling back to the default. */
const maxSeconds = numberOption({ key: "seconds", fallback: DEFAULT_SECONDS });

/**
 * Reads from the rule options how long a gap must be to let the singer breathe, falling back to the
 * default.
 */
const minRest = numberOption({ key: "rest", fallback: DEFAULT_REST });

/** Converts a position in ticks into elapsed seconds from the start of the song. */
type Clock = (tick: number) => number;

/** Run of sung notes with no breathing gap between them. */
type Phrase = Arr.NonEmptyReadonlyArray<Sounding>;

/**
 * Splits a melodic line into phrases wherever the silence between notes is long enough to breathe.
 */
const phrasesOf =
  (clock: Clock, rest: number) =>
  (line: readonly Sounding[]): readonly Phrase[] =>
    Arr.reduce(line, Arr.empty<Phrase>(), (phrases, note): readonly Phrase[] =>
      pipe(
        Arr.last(phrases),
        Option.filter((phrase) => clock(note.start) - clock(Arr.lastNonEmpty(phrase).end) < rest),
        Option.match({
          onNone: () => Arr.append(phrases, Arr.of(note)),
          onSome: (phrase) => Arr.append(Arr.dropRight(phrases, LAST), Arr.append(phrase, note)),
        }),
      ),
    );

/** Tick where the last note of a phrase stops sounding. */
const endOf = (phrase: Phrase): number =>
  pipe(
    phrase,
    Arr.map((sounding) => sounding.end),
    Arr.max(Num.Order),
  );

/**
 * Reports a phrase whose duration in seconds exceeds the allowed limit, asking for a short rest.
 */
const checkPhrase =
  (report: Reporter, clock: Clock, max: number) =>
  (phrase: Phrase): void => {
    const first = Arr.headNonEmpty(phrase);
    const seconds = clock(endOf(phrase)) - clock(first.start);
    if (seconds > max) {
      report(`${String(first.line)}:${String(first.start)}`, {
        line: first.line,
        column: first.column,
        message: `${first.track} sings for ${seconds.toFixed(DIGITS)} seconds without a rest`,
        detail: "Put a short rest in the phrase",
      });
    }
  };

/**
 * Lint rule that flags sung lines running too long without a rest for the singer to breathe.
 * @hime5 fumx.check-pop.breath
 */
export const breath: Rule = defineRule({
  meta: { description: "A sung line leaves room to breathe" },
  check: (context) => {
    const clock = clockOf(context.song);
    const check = checkPhrase(reporterOf(context), clock, maxSeconds(context.options));
    const split = phrasesOf(clock, minRest(context.options));
    const melodic = pipe(context.soundings, Arr.filter(hasRole(MELODIC)));
    for (const track of tracksOf(melodic)) {
      for (const phrase of split(topLineOf(track))) {
        check(phrase);
      }
    }
  },
});
