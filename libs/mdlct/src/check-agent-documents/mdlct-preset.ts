import { agnix, definePlugin, turned } from "@r_masseater/y8/rules";
import type { Plugin, RuleSet, Y8Config } from "@r_masseater/y8/rules";
import { Struct } from "effect";

import { agentsMd } from "./agents-md-preset.ts";
import type { AgentsMdOptions } from "./agents-md-preset.ts";
import { DIALECT_RULES } from "./dialect-rules.ts";
import { skillMd } from "./skill-md-preset.ts";
import type { SkillMdOptions } from "./skill-md-preset.ts";

/** @hime5 mdlct.mdlct-preset.dialect Every rule of the skill document dialect, registered under the mdlct plugin. */
const DIALECT: RuleSet = { plugin: "mdlct", rules: DIALECT_RULES };

/** @hime5 mdlct.mdlct-preset.links Dialect rules about link form and targets, applied to every Markdown file of a skill. */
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

/** @hime5 mdlct.mdlct-preset.documents Dialect rules about frontmatter and headings, applied to usecase and reference documents of a skill. */
const DOCUMENTS: RuleSet = {
  plugin: DIALECT.plugin,
  rules: Struct.pick(DIALECT_RULES, [
    "document-frontmatter",
    "heading-form",
    "empty-prerequisites",
    "unreachable-document",
  ]),
};

/** @hime5 mdlct.mdlct-preset.skill Dialect rules applied to a SKILL.md entry file, all but the document frontmatter rule. */
const SKILL: RuleSet = {
  plugin: DIALECT.plugin,
  rules: Struct.omit(DIALECT_RULES, ["document-frontmatter", "unreachable-document"]),
};

/** @hime5 mdlct.mdlct-preset.dialect-plugin Plugin bundling the dialect rules so configs can register them under one name. */
export const dialectPlugin: Plugin = definePlugin({ rules: DIALECT.rules });

const dialect = (): Y8Config => ({
  plugins: { [DIALECT.plugin]: dialectPlugin },
  rules: turned("off")(DIALECT),
  overrides: [
    { files: ["**/skills/*/**/*.md"], rules: turned("error")(LINKS) },
    {
      files: ["**/skills/*/usecases/**/*.md", "**/skills/*/references/**/*.md"],
      rules: turned("error")(DOCUMENTS),
    },
    { files: ["**/skills/*/SKILL.md"], rules: turned("error")(SKILL) },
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
