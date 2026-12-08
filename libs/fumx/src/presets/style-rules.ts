import { Match, Schema } from "effect";

import { MixHabitSchema, mixKeyOf } from "./mix-habit.ts";

/**
 * Ways a style relates to a habit keyed by themselves, so a rule names its relation rather than spelling it.
 * @hime5 fumx.style-rules.habit-kind-by-name
 */
export const HABIT_KIND = { keep: "keep", fix: "fix", suggest: "suggest" } as const;

/**
 * Whether a style keeps a habit, is fixing it, or would suit it.
 * @hime5 fumx.style-rules.habit-kinds
 */
export const HABIT_KINDS = [HABIT_KIND.keep, HABIT_KIND.fix, HABIT_KIND.suggest] as const;

/** One of the ways a style relates to a habit. */
export type HabitKind = (typeof HABIT_KINDS)[number];

/** A chord change habit: a preceding context and the chord that follows. */
export const ChordHabitSchema = Schema.Struct({
  type: Schema.Literal("chord"),
  context: Schema.String,
  next: Schema.String,
});

/** What a habit is about: a chord change or a mixing pattern. */
export const SubjectSchema = Schema.Union([ChordHabitSchema, MixHabitSchema]);

/** A chord change or mixing pattern that a habit is about. */
export type Subject = typeof SubjectSchema.Type;

/** A habit of a style with its kind, the aim it serves and an optional reason. */
export const HabitRuleSchema = Schema.Struct({
  habit: SubjectSchema,
  kind: Schema.Literals(HABIT_KINDS),
  aim: Schema.String,
  reason: Schema.optionalKey(Schema.String),
});

/** A habit of a style with its kind, aim and optional reason. */
export type HabitRule = typeof HabitRuleSchema.Type;

/** A named style and the habits that describe it. */
export const StyleRulesSchema = Schema.Struct({
  name: Schema.String,
  habits: Schema.Array(HabitRuleSchema),
});

/** A named style and its habits. */
export type StyleRules = typeof StyleRulesSchema.Type;

/** Short label of a habit subject used in messages and finding ids. */
export const subjectKeyOf = (subject: Subject): string =>
  Match.value(subject).pipe(
    Match.when({ type: "chord" }, (chord) => `${chord.context} → ${chord.next}`),
    Match.orElse(mixKeyOf),
  );
