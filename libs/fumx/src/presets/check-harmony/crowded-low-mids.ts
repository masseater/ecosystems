import { Array as Arr, Option, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import type { Bar } from "#/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";
import { numberOption } from "#/presets/options.ts";
import { hasRole, isPitched, reporterOf, soundingAt } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/**
 * Sixteenth notes in a whole note, the grid the bar is sampled on.
 * @hime5 fumx.crowded-low-mids.sixteenths-per-whole
 */
const SIXTEENTHS_PER_WHOLE = 16;

/**
 * Ticks in a sixteenth note, the step between sampled moments.
 * @hime5 fumx.crowded-low-mids.sixteenth
 */
const SIXTEENTH = TICKS_PER_WHOLE / SIXTEENTHS_PER_WHOLE;

/**
 * Lowest MIDI pitch counted in the low mids, A2.
 * @hime5 fumx.crowded-low-mids.low-mid-floor
 */
const LOW_MID_FLOOR = 45;

/**
 * Lowest MIDI pitch counted in the low mids for a bass part, which plays lower by design.
 * @hime5 fumx.crowded-low-mids.bass-floor
 */
const BASS_FLOOR = 40;

/**
 * Highest MIDI pitch counted in the low mids, B3.
 * @hime5 fumx.crowded-low-mids.low-mid-ceiling
 */
const LOW_MID_CEILING = 59;

/**
 * Notes allowed to sound at once in the low mids when the rule is not configured.
 * @hime5 fumx.crowded-low-mids.default-max
 */
const DEFAULT_MAX = 3;

/** Reads the configured limit of simultaneous low-mid notes, falling back to the default. */
const maxNotes = numberOption({ key: "max", fallback: DEFAULT_MAX });

/** Lowest pitch at which a note counts toward the low mids, lower for bass parts. */
const floorOf = (sounding: Sounding): number => {
  if (hasRole(["bass"])(sounding)) {
    return BASS_FLOOR;
  }
  return LOW_MID_FLOOR;
};

/** Tells whether a pitched note sits in the low-mid band. */
const inLowMids = (sounding: Sounding): boolean =>
  isPitched(sounding) && sounding.midi <= LOW_MID_CEILING && sounding.midi >= floorOf(sounding);

/** Sixteenth-note moments of a bar at which crowding is checked. */
const stepsOf = (bar: Bar): readonly number[] =>
  Arr.makeBy(Math.ceil(bar.length / SIXTEENTH), (index) => bar.start + index * SIXTEENTH);

/** Distinct low-mid notes sounding at a moment, counting a repeated pitch on one track once. */
const crowdAt =
  (low: readonly Sounding[]) =>
  (tick: number): readonly Sounding[] =>
    pipe(
      soundingAt(low)(tick),
      Arr.dedupeWith((left, right) => left.track === right.track && left.midi === right.midi),
    );

/** Lists note names for a finding's message. */
const spellingsOf = (notes: readonly Sounding[]): string =>
  pipe(
    notes,
    Arr.map((note) => note.spelling),
    Arr.join(", "),
  );

/** Reports the first moment in a bar where more low-mid notes sound than allowed. */
const checkBar =
  (report: Reporter, low: readonly Sounding[], max: number) =>
  (bar: Bar): void => {
    const crowded = pipe(
      stepsOf(bar),
      Arr.map(crowdAt(low)),
      Arr.findFirst((notes) => notes.length > max),
    );
    for (const notes of Option.toArray(crowded)) {
      for (const first of Option.toArray(Arr.head(notes))) {
        report(String(bar.index), {
          line: first.line,
          column: first.column,
          message: `${String(notes.length)} notes crowd the low mids in bar ${String(bar.index)}: ${spellingsOf(notes)}`,
          detail: "Thin the chord or move notes out of A2-B3",
        });
      }
    }
  };

/**
 * Song rule that flags too many notes sounding together between A2 and B3.
 * @hime5 fumx.crowded-low-mids.rule
 */
export const crowdedLowMids: Rule = defineRule({
  meta: { description: "Few notes pile up between A2 and B3 at once" },
  check: (context) => {
    const low = pipe(context.soundings, Arr.filter(inLowMids));
    const check = checkBar(reporterOf(context), low, maxNotes(context.options));
    for (const bar of context.song.bars) {
      check(bar);
    }
  },
});
