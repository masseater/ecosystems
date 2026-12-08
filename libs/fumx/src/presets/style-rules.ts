import { Match, Schema } from "effect";

import { MixHabitSchema, mixKeyOf } from "./mix-habit.ts";

/** @hime5 fumx.style-rules.habit-kind-by-name Ways a style relates to a habit keyed by themselves, so a rule names its relation rather than spelling it. */
export const HABIT_KIND = { keep: "keep", fix: "fix", suggest: "suggest" } as const;

/** @hime5 fumx.style-rules.habit-kinds Whether a style keeps a habit, is fixing it, or would suit it. */
export const HABIT_KINDS = [HABIT_KIND.keep, HABIT_KIND.fix, HABIT_KIND.suggest] as const;

export type HabitKind = (typeof HABIT_KINDS)[number];

export const ChordHabitSchema = Schema.Struct({
  type: Schema.Literal("chord"),
  context: Schema.String,
  next: Schema.String,
});

export const SubjectSchema = Schema.Union([ChordHabitSchema, MixHabitSchema]);

export type Subject = typeof SubjectSchema.Type;

export const HabitRuleSchema = Schema.Struct({
  habit: SubjectSchema,
  kind: Schema.Literals(HABIT_KINDS),
  aim: Schema.String,
  reason: Schema.optionalKey(Schema.String),
});

export type HabitRule = typeof HabitRuleSchema.Type;

export const StyleRulesSchema = Schema.Struct({
  name: Schema.String,
  habits: Schema.Array(HabitRuleSchema),
});

export type StyleRules = typeof StyleRulesSchema.Type;

export const subjectKeyOf = (subject: Subject): string =>
  Match.value(subject).pipe(
    Match.when({ type: "chord" }, (chord) => `${chord.context} → ${chord.next}`),
    Match.orElse(mixKeyOf),
  );
