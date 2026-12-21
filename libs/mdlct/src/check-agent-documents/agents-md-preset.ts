import { definePlugin } from "@r_masseater/y8";
import type { Y8Settings } from "@r_masseater/y8";
import {
  maxLines,
  noShouting,
  noTimeSensitive,
  turned,
  whenGiven,
  withOptions,
} from "@r_masseater/y8-rules";
import type { RuleSet, Rules } from "@r_masseater/y8-rules";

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

/** @hime5 mdlct.agents-md-preset.plugin */
const PLUGIN = "agents-md";

/** @hime5 mdlct.agents-md-preset.root-lines */
const ROOT_LINES = 100;

/** @hime5 mdlct.agents-md-preset.workspace-lines */
const WORKSPACE_LINES = 20;

/** @hime5 mdlct.agents-md-preset.agents-length */
const agentsLength = maxLines({
  fallback: ROOT_LINES,
  description: "Agent instructions stay short: the code and the skills hold the details",
});

/** @hime5 mdlct.agents-md-preset.every */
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

/** @hime5 mdlct.agents-md-preset.root */
const ROOT: RuleSet = {
  plugin: PLUGIN,
  rules: {
    sections: agentsSections,
    commands: agentsCommands,
    "stack-sentence": agentsStackSentence,
  },
};

/** @hime5 mdlct.agents-md-preset.workspace */
const WORKSPACE: RuleSet = { plugin: PLUGIN, rules: { "workspace-shape": agentsWorkspaceShape } };

/** @hime5 mdlct.agents-md-preset.agents-md-plugin */
export const agentsMdPlugin: ReturnType<typeof definePlugin> = definePlugin({
  rules: { ...EVERY.rules, ...ROOT.rules, ...WORKSPACE.rules },
});

/** @hime5 mdlct.agents-md-preset.agents-md-options */
export interface AgentsMdOptions {
  readonly rootTitle?: string;
  readonly sections?: readonly (readonly string[])[];
  readonly commands?: readonly string[];
  readonly stack?: readonly string[];
  readonly skillNames?: SkillNameOptions;
}

const option = withOptions(PLUGIN);

const rootRules = ({ sections, commands, stack, rootTitle }: AgentsMdOptions): Rules => ({
  ...option("length", { max: ROOT_LINES }),
  ...whenGiven((value) => option("sections", { sections: value }))(sections),
  ...whenGiven((headings) => option("commands", { headings }))(commands),
  ...whenGiven((headings) => option("stack-sentence", { headings }))(stack),
  ...whenGiven((value) => option("title", { rootTitle: value }))(rootTitle),
});

export const agentsMd = (options: AgentsMdOptions = {}): Y8Settings => ({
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
