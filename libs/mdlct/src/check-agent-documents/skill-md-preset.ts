import { definePlugin } from "@r_masseater/y8";
import { noShouting, noTimeSensitive, turned, withOptions } from "@r_masseater/y8-rules";

import { noSkillNames } from "#/check-agent-documents/skill-names.ts";
import type { SkillNameOptions } from "#/check-agent-documents/skill-names.ts";
import type { RuleSet, Y8Settings } from "#/check-agent-documents/y8-types.ts";

import { codePathExists, scriptCommandsOutsideSkillMd } from "./code-path-rules.ts";
import {
  skillDescriptionPerson,
  skillNoSteps,
  skillNoWhenSection,
  skillTitle,
  skillUsecases,
} from "./skill-rules.ts";
import { skillListFirst, skillSectionNames } from "./skill-sections.ts";

/** @hime5 mdlct.skill-md-preset.skill */
const SKILL: RuleSet = {
  plugin: "skill-md",
  rules: {
    title: skillTitle,
    usecases: skillUsecases,
    "section-names": skillSectionNames,
    "list-first": skillListFirst,
    "description-person": skillDescriptionPerson,
    "no-when-section": skillNoWhenSection,
    "no-steps": skillNoSteps,
    "no-time-sensitive": noTimeSensitive(),
    "no-skill-names": noSkillNames,
    "no-shouting": noShouting(),
    "code-paths-exist": codePathExists,
    "script-commands-outside-skill-md": scriptCommandsOutsideSkillMd,
  },
};

/** @hime5 mdlct.skill-md-preset.skill-md-plugin */
export const skillMdPlugin: ReturnType<typeof definePlugin> = definePlugin({ rules: SKILL.rules });

/** @hime5 mdlct.skill-md-preset.skill-md-options */
export interface SkillMdOptions {
  readonly skillNames?: SkillNameOptions;
}

const option = withOptions(SKILL.plugin);

export const skillMd = ({ skillNames = {} }: SkillMdOptions = {}): Y8Settings => ({
  plugins: { [SKILL.plugin]: skillMdPlugin },
  rules: turned("off")(SKILL),
  overrides: [
    {
      files: ["**/skills/*/**/*.md"],
      rules: {
        [`${SKILL.plugin}/no-time-sensitive`]: "error",
        ...option("no-skill-names", { ...skillNames }),
      },
    },
    {
      files: ["**/skills/*/SKILL.md"],
      rules: {
        ...turned("error")(SKILL),
        ...option("no-skill-names", { ...skillNames }),
        ...option("code-paths-exist", { fromRoot: false }),
        [`${SKILL.plugin}/script-commands-outside-skill-md`]: "off",
      },
    },
    {
      files: ["**/skills/*/usecases/**/*.md", "**/skills/*/references/**/*.md"],
      rules: { [`${SKILL.plugin}/script-commands-outside-skill-md`]: "error" },
    },
  ],
});
