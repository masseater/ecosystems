import { definePlugin } from "#/lint.ts";
import type { LintConfig, Plugin } from "#/lint.ts";
import type { StyleRules } from "#/presets/style-rules.ts";

import { habitRuleOf } from "./habit-rule.ts";

/** Lint plugin whose keep, fix and suggest rules check a song against the given habits. */
export const styleRulesPluginOf = (rules: StyleRules): Plugin =>
  definePlugin({
    rules: {
      keep: habitRuleOf({ rules, kind: "keep" }),
      fix: habitRuleOf({ rules, kind: "fix" }),
      suggest: habitRuleOf({ rules, kind: "suggest" }),
    },
  });

/** The plugin name to register the habit rules under and the habits they check. */
export type StyleRulesPreset = Readonly<{ plugin: string; rules: StyleRules }>;

/**
 * Lint config that registers the habit rules under a plugin name, failing on fixes and warning on
 * habits to keep or suggestions.
 */
export const styleRules = ({ plugin, rules }: StyleRulesPreset): LintConfig => ({
  plugins: { [plugin]: styleRulesPluginOf(rules) },
  rules: {
    [`${plugin}/keep`]: "warn",
    [`${plugin}/fix`]: "error",
    [`${plugin}/suggest`]: "warn",
  },
});
