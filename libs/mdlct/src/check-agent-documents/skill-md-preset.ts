import {
  definePlugin,
  noShouting,
  noTimeSensitive,
  turned,
  whenGiven,
  withOptions,
} from "@r_masseater/y8/rules";
import type { Plugin, RuleSet, Y8Config } from "@r_masseater/y8/rules";

import { skillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import type { SkillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import { noSkillNames } from "#/check-agent-documents/skill-names.ts";

import { codePathExists } from "./code-path-rules.ts";
import {
  skillDescriptionPerson,
  skillListFirst,
  skillNoSteps,
  skillNoWhenSection,
  skillPurposeFirst,
  skillTitle,
  skillUsecases,
} from "./skill-rules.ts";

/**
 * Rules applied to a skill's SKILL.md, such as its title, purpose first and no step lists.
 * @hime5 mdlct.skill-md-preset.skill
 */
const SKILL: RuleSet = {
  plugin: "skill-md",
  rules: {
    title: skillTitle,
    "purpose-first": skillPurposeFirst,
    usecases: skillUsecases,
    "list-first": skillListFirst,
    "description-person": skillDescriptionPerson,
    "no-when-section": skillNoWhenSection,
    "no-steps": skillNoSteps,
    "no-time-sensitive": noTimeSensitive,
    "no-skill-names": noSkillNames,
    "no-shouting": noShouting,
    "code-paths-exist": codePathExists,
  },
};

/**
 * Plugin bundling the SKILL.md rules so configs can register them under one name.
 * @hime5 mdlct.skill-md-preset.skill-md-plugin
 */
export const skillMdPlugin: Plugin = definePlugin({ rules: SKILL.rules });

/**
 * Settings a repository gives the SKILL.md preset: purpose, usecase and list headings and skill
 * names.
 */
export interface SkillMdOptions {
  readonly purpose?: readonly string[];
  readonly usecases?: readonly string[];
  readonly lists?: readonly string[];
  readonly skillNames?: SkillNameOptions;
}

/** Writes a rule entry with options under the SKILL.md plugin's prefix. */
const option = withOptions(SKILL.plugin);

/**
 * Preset that turns the SKILL.md rules on for skill entry files and the expiring-wording check for
 * every skill document.
 */
export const skillMd = (options: SkillMdOptions = {}): Y8Config => ({
  plugins: { [SKILL.plugin]: skillMdPlugin },
  rules: turned("off")(SKILL),
  overrides: [
    {
      files: ["**/skills/*/**/*.md"],
      rules: {
        [`${SKILL.plugin}/no-time-sensitive`]: "error",
        ...option("no-skill-names", skillNameOptions(options.skillNames ?? {})),
      },
    },
    {
      files: ["**/skills/*/SKILL.md"],
      rules: {
        ...turned("error")(SKILL),
        ...option("no-skill-names", skillNameOptions(options.skillNames ?? {})),
        ...option("code-paths-exist", { fromRoot: false }),
        ...whenGiven((headings) => option("purpose-first", { headings }))(options.purpose),
        ...whenGiven((headings) => option("usecases", { headings }))(options.usecases),
        ...whenGiven((lists) => option("list-first", { lists }))(options.lists),
      },
    },
  ],
});
