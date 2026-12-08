import { Match, Schema } from "effect";

import { MIXER_PARAMETERS } from "#/index.ts";

/** @hime5 fumx.mix-habit.track-schema */
const Track = Schema.String;

/** @hime5 fumx.mix-habit.move-schema */
export const MoveSchema = Schema.Struct({
  type: Schema.Literal("move"),
  track: Track,
  parameter: Schema.Literals(MIXER_PARAMETERS),
  direction: Schema.Literals(["up", "down"]),
  edge: Schema.Literals(["before", "after"]),
});

/** @hime5 fumx.mix-habit.level-schema */
export const LevelSchema = Schema.Struct({
  type: Schema.Literal("level"),
  track: Track,
  decibels: Schema.Finite,
});

/** @hime5 fumx.mix-habit.pan-schema */
export const PanSchema = Schema.Struct({
  type: Schema.Literal("pan"),
  track: Track,
  pan: Schema.Finite,
});

/** @hime5 fumx.mix-habit.send-schema */
export const SendSchema = Schema.Struct({
  type: Schema.Literal("send"),
  track: Track,
  bus: Schema.String,
  amount: Schema.Finite,
});

/** @hime5 fumx.mix-habit.mix-habit-schema */
export const MixHabitSchema = Schema.Union([MoveSchema, LevelSchema, PanSchema, SendSchema]);

export type MixHabit = typeof MixHabitSchema.Type;

/** @hime5 fumx.mix-habit.percent */
const PERCENT = 100;

const percentOf = (share: number): string => `${String(Math.round(share * PERCENT))}%`;

/** @hime5 fumx.mix-habit.arrows */
const ARROWS = { up: "↑", down: "↓" } as const;

export const mixKeyOf: (habit: MixHabit) => string = Match.type<MixHabit>().pipe(
  Match.discriminatorsExhaustive("type")({
    move: (move) =>
      `${move.track} ${move.parameter} ${ARROWS[move.direction]} ${move.edge} section`,
    level: (level) => `${level.track} volume ${String(level.decibels)}dB from loudest`,
    pan: (pan) => `${pan.track} pan ${percentOf(pan.pan)}`,
    send: (send) => `${send.track} send ${send.bus} ${percentOf(send.amount)}`,
  }),
);
