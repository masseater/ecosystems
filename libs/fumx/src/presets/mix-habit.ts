import { Match, Schema } from "effect";

import { MIXER_PARAMETERS } from "#/index.ts";

/** Track key a mix habit refers to, with copy suffixes removed. */
const Track = Schema.String;

/** A mixer parameter automated up or down right before or after a section boundary. */
export const MoveSchema = Schema.Struct({
  type: Schema.Literal("move"),
  track: Track,
  parameter: Schema.Literals(MIXER_PARAMETERS),
  direction: Schema.Literals(["up", "down"]),
  edge: Schema.Literals(["before", "after"]),
});

/** A track's volume relative to the loudest track of the song, in decibels. */
export const LevelSchema = Schema.Struct({
  type: Schema.Literal("level"),
  track: Track,
  decibels: Schema.Finite,
});

/** A track's stereo position, from left to right. */
export const PanSchema = Schema.Struct({
  type: Schema.Literal("pan"),
  track: Track,
  pan: Schema.Finite,
});

/** How much of a track goes to an effect bus. */
export const SendSchema = Schema.Struct({
  type: Schema.Literal("send"),
  track: Track,
  bus: Schema.String,
  amount: Schema.Finite,
});

/** Any recurring mixing choice that can be learned from songs and compared across them. */
export const MixHabitSchema = Schema.Union([MoveSchema, LevelSchema, PanSchema, SendSchema]);

/** A mixing choice learned from a song: a move, a level, a pan or a send. */
export type MixHabit = typeof MixHabitSchema.Type;

/**
 * Factor that shows a share between zero and one as a percentage.
 * @hime5 fumx.mix-habit.percent
 */
const PERCENT = 100;

/** Formats a share between zero and one as a rounded percentage. */
const percentOf = (share: number): string => `${String(Math.round(share * PERCENT))}%`;

/**
 * Arrow symbols that show the direction of an automated move in a habit key.
 * @hime5 fumx.mix-habit.arrows
 */
const ARROWS = { up: "↑", down: "↓" } as const;

/**
 * Writes a mix habit as a readable key, so equal habits from different songs can be counted
 * together.
 */
export const mixKeyOf: (habit: MixHabit) => string = Match.type<MixHabit>().pipe(
  Match.discriminatorsExhaustive("type")({
    move: (move) =>
      `${move.track} ${move.parameter} ${ARROWS[move.direction]} ${move.edge} section`,
    level: (level) => `${level.track} volume ${String(level.decibels)}dB from loudest`,
    pan: (pan) => `${pan.track} pan ${percentOf(pan.pan)}`,
    send: (send) => `${send.track} send ${send.bus} ${percentOf(send.amount)}`,
  }),
);
