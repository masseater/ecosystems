import {
  definePlugin,
  maxLines,
  noShouting,
  noTimeSensitive,
  turned,
  whenGiven,
  withOptions,
} from "@r_masseater/y8/rules";
import type { Plugin, RuleSet, Rules, Y8Config } from "@r_masseater/y8/rules";

import { skillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import type { SkillNameOptions } from "#/check-agent-documents/skill-name-options.ts";
import { noSkillNames } from "#/check-agent-documents/skill-names.ts";

import {
  agentsCommands,
  agentsEnglish,
  agentsNoStructure,
  agentsOpening,
  agentsSections,
  agentsSkillOwned,
  agentsStackSentence,
  agentsTitle,
  agentsWorkspaceShape,
} from "./agents-rules.ts";
import { codePathExists } from "./code-path-rules.ts";

/**
 * Plugin name under which every AGENTS.md rule is registered and configured.
 * @hime5 mdlct.agents-md-preset.plugin
 */
const PLUGIN = "agents-md";

/**
 * Line limit for the repository's root agent instructions, which may hold more than a workspace's.
 * @hime5 mdlct.agents-md-preset.root-lines
 */
const ROOT_LINES = 100;

/**
 * Line limit for a workspace's agent instructions, which should describe only that workspace.
 * @hime5 mdlct.agents-md-preset.workspace-lines
 */
const WORKSPACE_LINES = 20;

/**
 * Rule that keeps agent instructions short, since the code and skills hold the details.
 * @hime5 mdlct.agents-md-preset.agents-length
 */
const agentsLength = maxLines({
  fallback: ROOT_LINES,
  description: "Agent instructions stay short: the code and the skills hold the details",
});

/**
 * Rules applied to every AGENTS.md and CLAUDE.md, at the root and in workspaces.
 * @hime5 mdlct.agents-md-preset.every
 */
const EVERY: RuleSet = {
  plugin: PLUGIN,
  rules: {
    title: agentsTitle,
    english: agentsEnglish,
    opening: agentsOpening,
    "skill-owned": agentsSkillOwned,
    "no-structure": agentsNoStructure,
    "no-skill-names": noSkillNames,
    "no-shouting": noShouting,
    "no-time-sensitive": noTimeSensitive,
    length: agentsLength,
    "code-paths-exist": codePathExists,
  },
};

/**
 * Rules applied only to the repository's root agent instructions, such as required sections and
 * commands.
 * @hime5 mdlct.agents-md-preset.root
 */
const ROOT: RuleSet = {
  plugin: PLUGIN,
  rules: {
    sections: agentsSections,
    commands: agentsCommands,
    "stack-sentence": agentsStackSentence,
  },
};

/**
 * Rules applied only to a workspace's agent instructions, which must keep a workspace shape.
 * @hime5 mdlct.agents-md-preset.workspace
 */
const WORKSPACE: RuleSet = { plugin: PLUGIN, rules: { "workspace-shape": agentsWorkspaceShape } };

/**
 * Plugin bundling every agent instructions rule so a config can register them under one name.
 * @hime5 mdlct.agents-md-preset.agents-md-plugin
 */
export const agentsMdPlugin: Plugin = definePlugin({
  rules: { ...EVERY.rules, ...ROOT.rules, ...WORKSPACE.rules },
});

/**
 * Settings a repository gives the agent instructions preset: expected title, sections, command and
 * stack headings, and skill names.
 */
export interface AgentsMdOptions {
  readonly rootTitle?: string;
  readonly sections?: readonly (readonly string[])[];
  readonly commands?: readonly string[];
  readonly stack?: readonly string[];
  readonly skillNames?: SkillNameOptions;
}

/** Writes a rule entry with options under the agent instructions plugin's prefix. */
const option = withOptions(PLUGIN);

/**
 * Rule entries for the root agent instructions, adding options only for settings the repository
 * gave.
 */
const rootRules = ({ sections, commands, stack, rootTitle }: AgentsMdOptions): Rules => ({
  ...option("length", { max: ROOT_LINES }),
  ...whenGiven((value) => option("sections", { sections: value }))(sections),
  ...whenGiven((headings) => option("commands", { headings }))(commands),
  ...whenGiven((headings) => option("stack-sentence", { headings }))(stack),
  ...whenGiven((value) => option("title", { rootTitle: value }))(rootTitle),
});

/**
 * Preset that turns the agent instructions rules on for AGENTS.md and CLAUDE.md, with root and
 * workspace variants.
 */
export const agentsMd = (options: AgentsMdOptions = {}): Y8Config => ({
  plugins: { [PLUGIN]: agentsMdPlugin },
  rules: { ...turned("off")(EVERY), ...turned("off")(ROOT), ...turned("off")(WORKSPACE) },
  overrides: [
    {
      files: ["**/AGENTS.md", "**/CLAUDE.md"],
      rules: {
        ...turned("error")(EVERY),
        ...option("length", { max: WORKSPACE_LINES }),
        ...option("no-skill-names", skillNameOptions(options.skillNames ?? {})),
        ...turned("error")(WORKSPACE),
      },
    },
    {
      files: ["AGENTS.md", "CLAUDE.md"],
      rules: { ...turned("off")(WORKSPACE), ...turned("error")(ROOT), ...rootRules(options) },
    },
  ],
});
