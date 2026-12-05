import { definePlugin } from "#/app/lint.ts";
import type { LintConfig, Plugin } from "#/app/lint.ts";
import type { StyleRules } from "#/app/presets/shared/lib/style-rules.ts";

import { habitRuleOf } from "./habit-rule.ts";

export const styleRulesPluginOf = (rules: StyleRules): Plugin =>
  definePlugin({
    rules: {
      keep: habitRuleOf({ rules, kind: "keep" }),
      fix: habitRuleOf({ rules, kind: "fix" }),
      suggest: habitRuleOf({ rules, kind: "suggest" }),
    },
  });

export type StyleRulesPreset = Readonly<{ plugin: string; rules: StyleRules }>;

export const styleRules = ({ plugin, rules }: StyleRulesPreset): LintConfig => ({
  plugins: { [plugin]: styleRulesPluginOf(rules) },
  rules: {
    [`${plugin}/keep`]: "warn",
    [`${plugin}/fix`]: "error",
    [`${plugin}/suggest`]: "warn",
  },
});
