import { definePlugin } from "#/lint.ts";
import type { LintConfig, Plugin } from "#/lint.ts";
import { HABIT_KIND } from "#/presets/style-rules.ts";
import type { StyleRules } from "#/presets/style-rules.ts";

import { habitRuleOf } from "./habit-rule.ts";

export const styleRulesPluginOf = (rules: StyleRules): Plugin =>
  definePlugin({
    rules: {
      keep: habitRuleOf({ rules, kind: HABIT_KIND.keep }),
      fix: habitRuleOf({ rules, kind: HABIT_KIND.fix }),
      suggest: habitRuleOf({ rules, kind: HABIT_KIND.suggest }),
    },
  });

/** @hime5 fumx.preset.style-rules-preset */
export type StyleRulesPreset = Readonly<{ plugin: string; rules: StyleRules }>;

export const styleRules = ({ plugin, rules }: StyleRulesPreset): LintConfig => ({
  plugins: { [plugin]: styleRulesPluginOf(rules) },
  rules: {
    [`${plugin}/keep`]: "warn",
    [`${plugin}/fix`]: "error",
    [`${plugin}/suggest`]: "warn",
  },
});
