import { definePlugin } from "@r_masseater/y8";
import type { Y8Settings } from "@r_masseater/y8";
import { noShouting, noTimeSensitive, turned, whenGiven, withOptions } from "@r_masseater/y8-rules";
import type { RuleSet } from "@r_masseater/y8-rules";

import { skillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import type { SkillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import { noSkillNames } from "#/check-agent-documents/skill-names.ts";

import { codePathExists, scriptCommandsOutsideSkillMd } from "./code-path-rules.ts";
import {
  skillDescriptionPerson,
  skillListFirst,
  skillNoSteps,
  skillNoWhenSection,
  skillPurposeFirst,
  skillTitle,
  skillUsecases,
} from "./skill-rules.ts";

/** @hime5 mdlct.skill-md-preset.skill */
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
    "script-commands-outside-skill-md": scriptCommandsOutsideSkillMd,
  },
};

/** @hime5 mdlct.skill-md-preset.skill-md-plugin */
export const skillMdPlugin: ReturnType<typeof definePlugin> = definePlugin({ rules: SKILL.rules });

/** @hime5 mdlct.skill-md-preset.skill-md-options */
export interface SkillMdOptions {
  readonly purpose?: readonly string[];
  readonly usecases?: readonly string[];
  readonly lists?: readonly string[];
  readonly skillNames?: SkillNameOptions;
}

const option = withOptions(SKILL.plugin);

export const skillMd = (options: SkillMdOptions = {}): Y8Settings => ({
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
        [`${SKILL.plugin}/script-commands-outside-skill-md`]: "off",
      },
    },
    {
      files: ["**/skills/*/usecases/**/*.md", "**/skills/*/references/**/*.md"],
      rules: { [`${SKILL.plugin}/script-commands-outside-skill-md`]: "error" },
    },
  ],
});
