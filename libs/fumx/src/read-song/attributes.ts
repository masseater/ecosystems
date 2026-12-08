import { Array as Arr, Number as Num, Option, pipe } from "effect";
import type { AstNode } from "langium";

import type { Edit, Lyric, PlayParam } from "#/song/index.ts";
import { ticksOf } from "#/ticks.ts";
import { countOf, millisecondsOf, secondsOf, semitonesOf, shareOf } from "#/units.ts";
import {
  isArticulation,
  isBend,
  isEvery,
  isFade,
  isGateLength,
  isLyric,
  isNudge,
  isPlayParam,
  isReleaseVelocity,
  isTie,
  isVelocity,
  isWith,
} from "#generated/langium/ast.ts";
import type { Attribute } from "#generated/langium/ast.ts";

import type { NoteFields } from "./items.ts";
import { playParamOf } from "./params.ts";
import { argumentsOf } from "./plugins.ts";
import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";

/** Modifiers written after a sounding, such as velocity, nudge, gate or lyric. */
export type Attributes = readonly Attribute[];

/**
 * Maximum of a velocity or gate share, and the default when none is written.
 * @hime5 fumx.attributes.full
 */
const FULL = 1;

/**
 * Zero used as the default nudge and the exclusive lower bound of velocity and gate.
 * @hime5 fumx.attributes.none
 */
const NONE = 0;

/** Reads how hard a sound is played, full strength when nothing is written. */
export const velocityOf: From<Attributes, number> = (attributes) =>
  Option.match(Arr.findFirst(attributes, isVelocity), {
    onNone: () => FULL,
    onSome: (velocity) => velocity.value ?? FULL,
  });

/** Reads in milliseconds how far a sound is shifted off its grid position. */
export const nudgeOf: From<Attributes, number> = (attributes) =>
  Option.match(Arr.findFirst(attributes, isNudge), {
    onNone: () => NONE,
    onSome: (nudge) => millisecondsOf(nudge.time),
  });

/** Reads in seconds how far a sound is shifted off its grid position. */
export const nudgeSecondsOf: From<Attributes, number> = (attributes) =>
  Option.match(Arr.findFirst(attributes, isNudge), {
    onNone: () => NONE,
    onSome: (nudge) => secondsOf(nudge.time),
  });

/** Collects the plugin arguments given to a sound with its with modifiers. */
export const argsOf: From<Attributes, NoteFields["args"]> = (attributes) =>
  pipe(
    attributes,
    Arr.filter(isWith),
    Arr.flatMap((given) => argumentsOf(given.arguments)),
  );

/** Collects the instrument parameters a sound sets while it plays. */
export const paramsOf: From<Attributes, readonly PlayParam[]> = (attributes) =>
  pipe(attributes, Arr.filter(isPlayParam), Arr.map(playParamOf));

/**
 * Tells whether a modifier makes sense only on a pitched note, such as a tie, lyric, bend or
 * articulation.
 */
const isNoteOnly: From<Attribute, boolean> = (attribute) =>
  isTie(attribute) ||
  isReleaseVelocity(attribute) ||
  isLyric(attribute) ||
  isBend(attribute) ||
  isGateLength(attribute) ||
  isArticulation(attribute);

/** Tells whether a modifier belongs only to an audio edit, namely its repetition or fade. */
const isEditOnly: From<Attribute, boolean> = (attribute) => isEvery(attribute) || isFade(attribute);

/** Checks that a value lies above a lower bound and at most one. */
const isAbove = (low: number, value: number): boolean => value > low && value <= FULL;

/** Checks that a value lies between a lower bound and one, both included. */
const isWithin = (low: number, value: number): boolean =>
  Num.between(value, { minimum: low, maximum: FULL });

/** Reports a velocity, release velocity or gate written outside the range it allows. */
const rangeProblemOf: From<Attribute, Option.Option<Problem>> = (attribute) => {
  if (
    isVelocity(attribute) &&
    Option.exists(Option.fromUndefinedOr(attribute.value), (value) => !isAbove(NONE, value))
  ) {
    return Option.some(problemAt(attribute)("value")("vel は 0 より大きく 1 以下で書きます"));
  }
  if (isReleaseVelocity(attribute) && !isWithin(NONE, attribute.value)) {
    return Option.some(problemAt(attribute)("value")("off は 0 から 1 で書きます"));
  }
  if (isGateLength(attribute) && !isAbove(NONE, shareOf(attribute.amount))) {
    return Option.some(problemAt(attribute)("amount")("gate は 0% より大きく 100% 以下で書きます"));
  }
  return Option.none();
};

/**
 * Builds a check that reports modifiers a kind of sounding does not accept along with values out of
 * range.
 */
const misplacedOf =
  (allowed: From<Attribute, boolean>, what: string): From<Attributes, readonly Problem[]> =>
  (attributes) => [
    ...pipe(
      attributes,
      Arr.filter((attribute) => !allowed(attribute)),
      Arr.map((attribute) => problemAt(attribute)("$type")(`${what}にはこの指定を書けません`)),
    ),
    ...pipe(attributes, Arr.map(rangeProblemOf), Arr.getSomes),
  ];

/** Reports modifiers written on a note that only an audio edit accepts. */
export const misplacedOnNote = misplacedOf((attribute) => !isEditOnly(attribute), "音符");

/** Reports modifiers written on a sample slice that only notes or edits accept. */
export const misplacedOnSound = misplacedOf(
  (attribute) => !isNoteOnly(attribute) && !isEditOnly(attribute),
  "この音",
);

/**
 * Reports modifiers written on a drum hit that it does not accept, allowing ties, release velocity
 * and bends.
 */
export const misplacedOnHit = misplacedOf(
  (attribute) =>
    isTie(attribute) ||
    isReleaseVelocity(attribute) ||
    isBend(attribute) ||
    (!isNoteOnly(attribute) && !isEditOnly(attribute)),
  "この音",
);

/** Reads how fast a note is released, if the song writes it. */
export const releaseVelocityOf: From<Attributes, Option.Option<number>> = (attributes) =>
  pipe(
    Arr.findFirst(attributes, isReleaseVelocity),
    Option.map((node) => node.value),
  );

/** Finds the tie that joins a sound to the next one, if any. */
export const tieOf: From<Attributes, Option.Option<AstNode>> = (attributes) =>
  Arr.findFirst(attributes, isTie);

/** Reports modifiers written on an audio edit other than its repetition, fade and nudge. */
export const misplacedOnEdit = misplacedOf(
  (attribute) => isEditOnly(attribute) || isNudge(attribute),
  "編集",
);

/**
 * Reads the syllable sung on a note, or that the note continues the previous syllable as a melisma.
 */
const lyricOf: From<Attributes, Option.Option<Lyric>> = (attributes) =>
  pipe(
    Arr.findFirst(attributes, isLyric),
    Option.map((node): Lyric => {
      if (node.melisma) {
        return { kind: "melisma" };
      }
      return { kind: "syllable", text: node.text ?? "" };
    }),
  );

/** Reads the share of its length a note sounds for, all of it when nothing is written. */
const gateOf: From<Attributes, number> = (attributes) =>
  Option.match(Arr.findFirst(attributes, isGateLength), {
    onNone: () => FULL,
    onSome: (gate) => shareOf(gate.amount),
  });

/** Reads the pitch bend curve of a sound as points in time and semitones. */
export const bendOf: From<Attributes, NoteFields["bend"]> = (attributes) =>
  Option.match(Arr.findFirst(attributes, isBend), {
    onNone: () => [],
    onSome: (bend) =>
      pipe(
        bend.points,
        Arr.map((point) => ({
          milliseconds: millisecondsOf(point.at),
          seconds: secondsOf(point.at),
          semitones: semitonesOf(point.amount),
        })),
      ),
  });

/** Reads every modifier a pitched note carries into the fields of a note item. */
export const noteFieldsOf: From<Attributes, NoteFields> = (attributes) => ({
  velocity: velocityOf(attributes),
  releaseVelocity: releaseVelocityOf(attributes),
  gate: gateOf(attributes),
  articulation: pipe(
    Arr.findFirst(attributes, isArticulation),
    Option.map((node) => node.kind),
  ),
  lyric: lyricOf(attributes),
  bend: bendOf(attributes),
  params: paramsOf(attributes),
  args: argsOf(attributes),
  tie: tieOf(attributes),
});

/** Reads how often an audio edit repeats and how many times, if the song says so. */
export const everyOf: From<Attributes, Edit["every"]> = (attributes) =>
  pipe(
    Arr.findFirst(attributes, isEvery),
    Option.flatMap((every) =>
      pipe(
        ticksOf(every.slice),
        Option.map((ticks) => ({
          ticks,
          count: pipe(Option.fromNullishOr(every.count), Option.map(countOf)),
        })),
      ),
    ),
  );

/** Reads in milliseconds how long an audio edit fades, if the song says so. */
export const fadeOf: From<Attributes, Edit["fadeMilliseconds"]> = (attributes) =>
  pipe(
    Arr.findFirst(attributes, isFade),
    Option.map((fade) => millisecondsOf(fade.time)),
  );
