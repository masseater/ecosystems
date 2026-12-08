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

/** @hime5 fumx.out-of-key.eighths-per-whole Eighth notes in a whole note, used to derive the longest note treated as an ornament. */
const EIGHTHS_PER_WHOLE = 8;

/** @hime5 fumx.out-of-key.ornament-length Longest duration, an eighth note in ticks, that a passing or neighbor note may have to be excused from the key check. */
const ORNAMENT = TICKS_PER_WHOLE / EIGHTHS_PER_WHOLE;

/** @hime5 fumx.out-of-key.half-step Smallest interval, in semitones, that counts as stepwise motion around an ornament. */
const HALF_STEP = 1;

/** @hime5 fumx.out-of-key.whole-step Largest interval, in semitones, that still counts as stepwise motion around an ornament. */
const WHOLE_STEP = 2;

/** @hime5 fumx.out-of-key.major-steps Semitone offsets from the tonic of each degree of the major scale. */
const MAJOR_STEPS = { tonic: 0, second: 2, third: 4, fourth: 5, fifth: 7, sixth: 9, seventh: 11 };

/** @hime5 fumx.out-of-key.minor-steps Semitone offsets from the tonic of minor scale degrees, including both natural and raised sixth and seventh so harmonic and melodic minor pass. */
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

/** @hime5 fumx.out-of-key.major-pitch-classes Pitch classes, relative to the tonic, that belong to a major key. */
const MAJOR = Rec.values(MAJOR_STEPS);

/** @hime5 fumx.out-of-key.minor-pitch-classes Pitch classes, relative to the tonic, that belong to a minor key in any of its common forms. */
const MINOR = Rec.values(MINOR_STEPS);

const stepsOf = (key: KeySpan): readonly number[] => {
  if (key.mode === "major") {
    return MAJOR;
  }
  return MINOR;
};

const inScale =
  (key: KeySpan) =>
  (midi: number): boolean =>
    Arr.contains(stepsOf(key), pitchClassOf(midi - key.pitchClass));

type Fits = (sounding: Sounding) => boolean;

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

const isStep = (from: Sounding, to: Sounding): boolean => {
  const distance = Math.abs(to.midi - from.midi);
  return Num.between(distance, { minimum: HALF_STEP, maximum: WHOLE_STEP });
};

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

const fitsOf =
  (keys: readonly KeySpan[], inChord: Fits): Fits =>
  (sounding) =>
    inChord(sounding) ||
    pipe(
      keyAt(keys)(sounding.bar),
      Option.match({ onNone: () => true, onSome: (key) => inScale(key)(sounding.midi) }),
    );

interface NoteCheck {
  readonly report: Reporter;
  readonly keys: readonly KeySpan[];
  readonly fits: Fits;
  readonly tracks: readonly (readonly Sounding[])[];
}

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

/** @hime5 fumx.check-pop.out-of-key Lint rule that flags notes outside both the implied key and the chord sounding under them. */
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
