import { Match, Schema } from "effect";

import { MixHabitSchema, mixKeyOf } from "./mix-habit.ts";

/** @hime5 fumx.style-rules.habit-kind-by-name */
export const HABIT_KIND = { keep: "keep", fix: "fix", suggest: "suggest" } as const;

/** @hime5 fumx.style-rules.habit-kinds */
export const HABIT_KINDS = [HABIT_KIND.keep, HABIT_KIND.fix, HABIT_KIND.suggest] as const;

export type HabitKind = (typeof HABIT_KINDS)[number];

/** @hime5 fumx.style-rules.chord-habit-schema */
export const ChordHabitSchema = Schema.Struct({
  type: Schema.Literal("chord"),
  context: Schema.String,
  next: Schema.String,
});

/** @hime5 fumx.style-rules.subject-schema */
export const SubjectSchema = Schema.Union([ChordHabitSchema, MixHabitSchema]);

export type Subject = typeof SubjectSchema.Type;

/** @hime5 fumx.style-rules.habit-rule-schema */
export const HabitRuleSchema = Schema.Struct({
  habit: SubjectSchema,
  kind: Schema.Literals(HABIT_KINDS),
  aim: Schema.String,
  reason: Schema.optionalKey(Schema.String),
});

export type HabitRule = typeof HabitRuleSchema.Type;

/** @hime5 fumx.style-rules.style-rules-schema */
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
