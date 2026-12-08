import { Array as Arr, Option, pipe } from "effect";

import { defineRule } from "#/lint.ts";
import type { Rule } from "#/lint.ts";
import { subjectKeyOf } from "#/presets/style-rules.ts";
import type { HabitKind, HabitRule, StyleRules } from "#/presets/style-rules.ts";
import { reporterOf } from "#/presets/voices.ts";

import { occasionsOf } from "./occasions.ts";

/** How a habit kind describes its rule, when it reports, and what its message says. */
type Wording = Readonly<{
  description: (name: string) => string;
  reportsWhen: boolean;
  message: (name: string, key: string) => string;
}>;

/**
 * Wording of each habit kind: kept habits and suggestions report where the habit is missing, fixed
 * habits where it appears.
 * @hime5 fumx.habit-rule.wordings
 */
const WORDINGS: Readonly<Record<HabitKind, Wording>> = {
  keep: {
    description: (name) => `Songs keep the habits of ${name}`,
    reportsWhen: false,
    message: (name, key) => `${name} keeps ${key} here`,
  },
  fix: {
    description: (name) => `Songs avoid the habits ${name} is fixing`,
    reportsWhen: true,
    message: (name, key) => `${key} is a habit ${name} is fixing`,
  },
  suggest: {
    description: (name) => `Habits that would fit ${name}`,
    reportsWhen: false,
    message: (name, key) => `${key} would fit ${name} here`,
  },
};

/** Detail of a finding: the habit's aim, followed by its reason when one is given. */
const detailOf = (habit: HabitRule): string =>
  pipe(
    Option.fromNullishOr(habit.reason),
    Option.match({
      onNone: () => habit.aim,
      onSome: (reason) => `${habit.aim}: ${reason}`,
    }),
  );

/** Style rules and the habit kind a generated lint rule checks. */
export type HabitRuleInput = Readonly<{ rules: StyleRules; kind: HabitKind }>;

/**
 * Builds a lint rule that reports each occasion where a song breaks the style's habits of one kind.
 */
export const habitRuleOf = ({ rules, kind }: HabitRuleInput): Rule => {
  const wording = WORDINGS[kind];
  const habits = pipe(
    rules.habits,
    Arr.filter((habit) => habit.kind === kind),
  );
  return defineRule({
    meta: { description: wording.description(rules.name) },
    check: (context) => {
      const report = reporterOf(context);
      for (const habit of habits) {
        const key = subjectKeyOf(habit.habit);
        for (const occasion of occasionsOf(context)(habit.habit)) {
          if (occasion.holds === wording.reportsWhen) {
            report(`${key}:${occasion.id}`, {
              line: occasion.line,
              column: occasion.column,
              message: wording.message(rules.name, key),
              detail: detailOf(habit),
            });
          }
        }
      }
    },
  });
};
