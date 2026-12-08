import { Array as Arr, Number as Num, Option, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { numberOption } from "#/presets/options.ts";
import { clockOf } from "#/presets/time.ts";
import { MELODIC, hasRole, reporterOf, topLineOf, tracksOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/** @hime5 fumx.breath.default-seconds Longest stretch a singer is expected to hold a phrase before needing air, used when the song sets no limit of its own. */
const DEFAULT_SECONDS = 8;

/** @hime5 fumx.breath.default-rest Shortest gap, in seconds, that counts as a breath between two sung notes unless the rule options give another. */
const DEFAULT_REST = 0.15;

/** @hime5 fumx.breath.message-digits Decimal places shown for the phrase length in the reported message. */
const DIGITS = 1;

/** @hime5 fumx.breath.last-phrase-count How many trailing phrases are dropped when the newest phrase is replaced with its extended copy. */
const LAST = 1;

const maxSeconds = numberOption({ key: "seconds", fallback: DEFAULT_SECONDS });

const minRest = numberOption({ key: "rest", fallback: DEFAULT_REST });

type Clock = (tick: number) => number;

type Phrase = Arr.NonEmptyReadonlyArray<Sounding>;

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

const endOf = (phrase: Phrase): number =>
  pipe(
    phrase,
    Arr.map((sounding) => sounding.end),
    Arr.max(Num.Order),
  );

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

/** @hime5 fumx.check-pop.breath Lint rule that flags sung lines running too long without a rest for the singer to breathe. */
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
