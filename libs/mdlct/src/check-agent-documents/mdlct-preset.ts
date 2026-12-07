import { agnix, definePlugin, turned } from "@r_masseater/y8/rules";
import type { Plugin, RuleSet, Y8Config } from "@r_masseater/y8/rules";
import { Struct } from "effect";

import { agentsMd } from "./agents-md-preset.ts";
import type { AgentsMdOptions } from "./agents-md-preset.ts";
import { DIALECT_RULES } from "./dialect-rules.ts";
import { skillMd } from "./skill-md-preset.ts";
import type { SkillMdOptions } from "./skill-md-preset.ts";

const DIALECT: RuleSet = { plugin: "mdlct", rules: DIALECT_RULES };

const LINKS: RuleSet = {
  plugin: DIALECT.plugin,
  rules: Struct.pick(DIALECT_RULES, [
    "reference-form",
    "reference-target",
    "absolute-path",
    "unpinned-url",
    "unarchived-url",
  ]),
};

export const dialectPlugin: Plugin = definePlugin({ rules: DIALECT.rules });

const dialect = (): Y8Config => ({
  plugins: { [DIALECT.plugin]: dialectPlugin },
  rules: turned("off")(DIALECT),
  overrides: [
    { files: ["**/skills/*/**/*.md"], rules: turned("error")(LINKS) },
    { files: ["**/skills/*/SKILL.md"], rules: turned("error")(DIALECT) },
  ],
});

const agentConfig = (): Y8Config => ({
  plugins: { agnix },
  rules: { "agnix/REF-002": "off", "agnix/AS-013": "off" },
});

export interface MdlctOptions {
  readonly agents?: AgentsMdOptions;
  readonly skills?: SkillMdOptions;
}

export const mdlct = (options: MdlctOptions = {}): Y8Config => ({
  extends: [dialect(), agentsMd(options.agents), skillMd(options.skills), agentConfig()],
});
