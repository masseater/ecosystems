import { agnix, definePlugin, turned } from "@r_masseater/y8/rules";
import type { Plugin, RuleSet, Y8Config } from "@r_masseater/y8/rules";
import { Struct } from "effect";

import { agentsMd } from "./agents-md-preset.ts";
import type { AgentsMdOptions } from "./agents-md-preset.ts";
import { DIALECT_RULES } from "./dialect-rules.ts";
import { skillMd } from "./skill-md-preset.ts";
import type { SkillMdOptions } from "./skill-md-preset.ts";

/**
 * Every rule of the skill document dialect, registered under the mdlct plugin.
 * @hime5 mdlct.mdlct-preset.dialect
 */
const DIALECT: RuleSet = { plugin: "mdlct", rules: DIALECT_RULES };

/**
 * Dialect rules about link form and targets, applied to every Markdown file of a skill.
 * @hime5 mdlct.mdlct-preset.links
 */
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

/**
 * Dialect rules about frontmatter and headings, applied to usecase and reference documents of a
 * skill.
 * @hime5 mdlct.mdlct-preset.documents
 */
const DOCUMENTS: RuleSet = {
  plugin: DIALECT.plugin,
  rules: Struct.pick(DIALECT_RULES, [
    "document-frontmatter",
    "heading-form",
    "empty-prerequisites",
    "unreachable-document",
  ]),
};

/**
 * Dialect rules applied to a SKILL.md entry file, all but the document frontmatter rule.
 * @hime5 mdlct.mdlct-preset.skill
 */
const SKILL: RuleSet = {
  plugin: DIALECT.plugin,
  rules: Struct.omit(DIALECT_RULES, ["document-frontmatter", "unreachable-document"]),
};

/**
 * Plugin bundling the dialect rules so configs can register them under one name.
 * @hime5 mdlct.mdlct-preset.dialect-plugin
 */
export const dialectPlugin: Plugin = definePlugin({ rules: DIALECT.rules });

/** Config that turns dialect rules on for the skill files each group of rules is meant for. */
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

/**
 * Config that enables the agnix agent configuration checks, minus two that do not fit these
 * repositories.
 */
const agentConfig = (): Y8Config => ({
  plugins: { agnix },
  rules: { "agnix/REF-002": "off", "agnix/AS-013": "off" },
});

/** Settings for the whole preset, split between the agent instructions part and the skill part. */
export interface MdlctOptions {
  readonly agents?: AgentsMdOptions;
  readonly skills?: SkillMdOptions;
}

/** Preset that checks agent instructions, skills and agent configuration together. */
export const mdlct = (options: MdlctOptions = {}): Y8Config => ({
  extends: [dialect(), agentsMd(options.agents), skillMd(options.skills), agentConfig()],
});
