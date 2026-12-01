import { String as Str, pipe } from "effect";

export const PACKAGE = `{ "name": "@scope/demo", "files": ["dist"] }`;
export const README =
  "# @scope/demo\n\nDemo does one thing.\n\n```sh\nnpm i @scope/demo\n```\n\nThe package ships agent skills for coding agents.\n";
const ROOT_TITLE = "# demo\n\nDemo repository.\n\n";
const STACK = "## Tech stack\n\nTypeScript.\n\n";
const COMMANDS = "## Commands\n\n```sh\nvp check\n```\n\n";
const RULES = "## Rules\n\n- Keep it short.\n";
export const ROOT_AGENTS = `${ROOT_TITLE}${STACK}${COMMANDS}${RULES}`;
export const SKILL =
  "---\nname: demo\ndescription: Demonstrates the preset.\n---\n\n# demo\n\n## Purpose\n\nShow the shape.\n";

export const PASSING: Readonly<Record<string, string>> = {
  "package.json": PACKAGE,
  "README.md": README,
  "AGENTS.md": ROOT_AGENTS,
  "skills/demo/SKILL.md": SKILL,
  "dist/index.js": "",
};

const README_LINES = 160;
const AGENTS_LINES = 110;
const STEPS = "1. a\n2. b\n3. c\n4. d\n5. e\n6. f\n";
const OTHER_SKILL =
  "---\nname: other-skill\ndescription: Another skill.\n---\n\n# other-skill\n\n## Purpose\n\nAnother.\n";

export interface RuleExample {
  readonly rule: string;
  readonly file: string;
  readonly files: Readonly<Record<string, string>>;
}

const readme = (rule: string, extra: string): RuleExample => ({
  rule,
  file: "README.md",
  files: { "README.md": `${README}\n${extra}` },
});

const agents = (rule: string, text: string): RuleExample => ({
  rule,
  file: "AGENTS.md",
  files: { "AGENTS.md": text },
});

const skill = (
  rule: string,
  extra: string,
  files: Readonly<Record<string, string>> = {},
): RuleExample => ({
  rule,
  file: "skills/demo/SKILL.md",
  files: { "skills/demo/SKILL.md": `${SKILL}\n${extra}`, ...files },
});

export const RULE_EXAMPLES: readonly RuleExample[] = [
  readme(
    "docs/link-forward-slash",
    String.raw`See [the guide](docs\guide.md).
`,
  ),
  readme("docs/no-local-path", "Run it from /home/alice/demo.\n"),
  readme("docs/no-email", "Write to alice@example.org.\n"),
  readme("docs/no-placeholder", "TODO: describe the rest.\n"),
  readme("readme/api-section", "## API\n\nIt takes options.\n"),
  readme("readme/length", pipe("Line.\n", Str.repeat(README_LINES))),
  readme("readme/no-toc", "## Contents\n\n- Usage\n"),
  readme("readme/no-requirements", "## Requirements\n\nNode.js.\n"),
  readme("readme/no-migration", "## Migration\n\nNothing changes.\n"),
  readme("readme/no-inline-project-docs", "## Contributing\n\nFork it.\n\nOpen a pull request.\n"),
  agents("agents-md/opening", `# demo\n\n${STACK}${COMMANDS}${RULES}`),
  agents("agents-md/no-structure", `${ROOT_AGENTS}\n\`\`\`text\nsrc\n├── app\n\`\`\`\n`),
  agents("agents-md/no-shouting", `${ROOT_AGENTS}- You MUST keep it short.\n`),
  agents("agents-md/length", `${ROOT_AGENTS}${pipe("- Keep it.\n", Str.repeat(AGENTS_LINES))}`),
  agents("agents-md/commands", `${ROOT_TITLE}${STACK}## Commands\n\nRun the checks.\n\n${RULES}`),
  agents(
    "agents-md/stack-sentence",
    `${ROOT_TITLE}## Tech stack\n\nTypeScript. Effect.\n\n${COMMANDS}${RULES}`,
  ),
  skill("skill-md/usecases", "", { "skills/demo/usecases/run.md": "# Run\n\nRun it.\n" }),
  skill("skill-md/no-steps", STEPS),
  skill("skill-md/no-time-sensitive", "As of 2026 it works.\n"),
  skill("skill-md/no-skill-names", "Use the `other-skill` skill.\n", {
    "skills/other-skill/SKILL.md": OTHER_SKILL,
  }),

  skill("skill-md/no-shouting", "You MUST show the shape.\n"),
  skill("skill-md/code-paths-exist", "Run `scripts/gone.ts`.\n", {
    "skills/demo/scripts/run.ts": "",
  }),
];
