import { Array as Arr, Number as Num, Option, Record as Rec, pipe } from "effect";

import type { KeySpan, Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";
import { isCommonChord } from "#/presets/chords.ts";
import { keyAt, keysOf } from "#/presets/keys.ts";
import { pitchClassOf } from "#/presets/pitch.ts";
import { hasRole, isPitched, reporterOf, soundingAt, tracksOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/**
 * Eighth notes in a whole note, used to derive the longest note treated as an ornament.
 * @hime5 fumx.out-of-key.eighths-per-whole
 */
const EIGHTHS_PER_WHOLE = 8;

/**
 * Longest duration, an eighth note in ticks, that a passing or neighbor note may have to be excused
 * from the key check.
 * @hime5 fumx.out-of-key.ornament-length
 */
const ORNAMENT = TICKS_PER_WHOLE / EIGHTHS_PER_WHOLE;

/**
 * Smallest interval, in semitones, that counts as stepwise motion around an ornament.
 * @hime5 fumx.out-of-key.half-step
 */
const HALF_STEP = 1;

/**
 * Largest interval, in semitones, that still counts as stepwise motion around an ornament.
 * @hime5 fumx.out-of-key.whole-step
 */
const WHOLE_STEP = 2;

/**
 * Semitone offsets from the tonic of each degree of the major scale.
 * @hime5 fumx.out-of-key.major-steps
 */
const MAJOR_STEPS = { tonic: 0, second: 2, third: 4, fourth: 5, fifth: 7, sixth: 9, seventh: 11 };

/**
 * Semitone offsets from the tonic of minor scale degrees, including both natural and raised sixth
 * and seventh so harmonic and melodic minor pass.
 * @hime5 fumx.out-of-key.minor-steps
 */
const MINOR_STEPS = {
  tonic: 0,
  second: 2,
  flatThird: 3,
  fourth: 5,
  fifth: 7,
  flatSixth: 8,
  raisedSixth: 9,
  flatSeventh: 10,
  leadingTone: 11,
};

/**
 * Pitch classes, relative to the tonic, that belong to a major key.
 * @hime5 fumx.out-of-key.major-pitch-classes
 */
const MAJOR = Rec.values(MAJOR_STEPS);

/**
 * Pitch classes, relative to the tonic, that belong to a minor key in any of its common forms.
 * @hime5 fumx.out-of-key.minor-pitch-classes
 */
const MINOR = Rec.values(MINOR_STEPS);

/** Picks the scale pitch classes that match the mode of a key. */
const stepsOf = (key: KeySpan): readonly number[] => {
  if (key.mode === "major") {
    return MAJOR;
  }
  return MINOR;
};

/** Tells whether a MIDI pitch belongs to the scale of a given key. */
const inScale =
  (key: KeySpan) =>
  (midi: number): boolean =>
    Arr.contains(stepsOf(key), pitchClassOf(midi - key.pitchClass));

/** Decides whether a note is harmonically acceptable where it sounds. */
type Fits = (sounding: Sounding) => boolean;

/**
 * Accepts a note that doubles a pitch class sounding in another bass or harmony part, or that is
 * part of a common chord its harmony voices form.
 */
const inChordOf = (soundings: readonly Sounding[]): Fits => {
  const harmony = pipe(soundings, Arr.filter(hasRole(["bass", "harmony"])));
  return (sounding) => {
    const under = soundingAt(harmony)(sounding.start);
    const shared = pipe(
      under,
      Arr.some(
        (other) =>
          other.track !== sounding.track &&
          pitchClassOf(other.midi) === pitchClassOf(sounding.midi),
      ),
    );
    const voicesChord =
      hasRole(["bass", "harmony"])(sounding) &&
      isCommonChord(
        pipe(
          under,
          Arr.map((other) => other.pitchClass),
        ),
      );
    return shared || voicesChord;
  };
};

/** Tells whether two notes are a half or whole step apart. */
const isStep = (from: Sounding, to: Sounding): boolean => {
  const distance = Math.abs(to.midi - from.midi);
  return Num.between(distance, { minimum: HALF_STEP, maximum: WHOLE_STEP });
};

/**
 * Finds the notes in the same track that end right where a note starts and start right where it
 * ends.
 */
const neighboursOf =
  (track: readonly Sounding[]) =>
  (sounding: Sounding): Option.Option<readonly [Sounding, Sounding]> => {
    const before = pipe(
      track,
      Arr.findLast((other) => other.end === sounding.start),
    );
    const after = pipe(
      track,
      Arr.findFirst((other) => other.start === sounding.end),
    );
    return Option.all([before, after]);
  };

/**
 * Recognizes a short passing or neighbor note approached and left by step from notes that fit,
 * which is allowed outside the key.
 */
const isOrnament =
  (fits: Fits, track: readonly Sounding[]) =>
  (sounding: Sounding): boolean =>
    sounding.end - sounding.start <= ORNAMENT &&
    pipe(
      neighboursOf(track)(sounding),
      Option.exists(
        ([before, after]) =>
          isStep(before, sounding) && isStep(sounding, after) && fits(before) && fits(after),
      ),
    );

/**
 * Accepts a note that fits the chord under it or the key of its bar, treating bars with no known
 * key as fitting.
 */
const fitsOf =
  (keys: readonly KeySpan[], inChord: Fits): Fits =>
  (sounding) =>
    inChord(sounding) ||
    pipe(
      keyAt(keys)(sounding.bar),
      Option.match({ onNone: () => true, onSome: (key) => inScale(key)(sounding.midi) }),
    );

/**
 * Everything the per-note key check needs: the reporter, the key spans, the fit test and the
 * tracks.
 */
interface NoteCheck {
  readonly report: Reporter;
  readonly keys: readonly KeySpan[];
  readonly fits: Fits;
  readonly tracks: readonly (readonly Sounding[])[];
}

/** Finds the track that a note belongs to among the grouped tracks. */
const trackOf =
  (tracks: readonly (readonly Sounding[])[]) =>
  (sounding: Sounding): readonly Sounding[] =>
    pipe(
      tracks,
      Arr.findFirst((candidate) =>
        pipe(
          candidate,
          Arr.some((other) => other.track === sounding.track),
        ),
      ),
      Option.getOrElse((): readonly Sounding[] => []),
    );

/** Reports a note that fits neither the key nor the chord under it and is not an ornament. */
const checkNote =
  ({ report, keys, fits, tracks }: NoteCheck) =>
  (sounding: Sounding): void => {
    const track = trackOf(tracks)(sounding);
    for (const key of Option.toArray(keyAt(keys)(sounding.bar))) {
      if (!fits(sounding) && !isOrnament(fits, track)(sounding)) {
        report(`${String(sounding.line)}:${String(sounding.column)}`, {
          line: sounding.line,
          column: sounding.column,
          message: `${sounding.spelling} in ${sounding.track} is outside ${key.tonic} ${key.mode} and the chord under it`,
          detail: "Move it a semitone, or ignore the line if the borrowed note is intended",
        });
      }
    }
  };

/**
 * Lint rule that flags notes outside both the implied key and the chord sounding under them.
 * @hime5 fumx.check-pop.out-of-key
 */
export const outOfKey: Rule = defineRule({
  meta: { description: "Notes stay in the key the notes around them imply" },
  check: (context) => {
    const keys = keysOf(context.song);
    const pitched = pipe(context.soundings, Arr.filter(isPitched));
    const fits = fitsOf(keys, inChordOf(context.soundings));
    const check = checkNote({ report: reporterOf(context), keys, fits, tracks: tracksOf(pitched) });
    for (const sounding of pitched) {
      check(sounding);
    }
  },
});
