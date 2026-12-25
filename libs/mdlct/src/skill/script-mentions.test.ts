import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, pipe } from "effect";
import { array, boolean, constantFrom, record } from "fast-check";

import { scriptMentions } from "./script-mentions.ts";
import type { MentionKind } from "./script-mentions.ts";

/** @hime5 mdlct.test.script-mentions.runs */
const RUNS = 100;

/** @hime5 mdlct.test.script-mentions.one */
const ONE = 1;

/** @hime5 mdlct.test.script-mentions.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 mdlct.test.script-mentions.authority */
const AUTHORITY = "libs/mdlct/fixtures/scripts/expected.json";

/** @hime5 mdlct.test.script-mentions.result */
const RESULT = "result";

/** @hime5 mdlct.test.script-mentions.form */
type Form = "inline" | "fence" | "expression" | "link" | "prose";

/** @hime5 mdlct.test.script-mentions.block */
interface Block {
  readonly form: Form;
  readonly script: Script;
}

/** @hime5 mdlct.test.script-mentions.plan */
interface Plan {
  readonly hasFrontmatter: boolean;
  readonly blocks: readonly Block[];
}

/** @hime5 mdlct.test.script-mentions.mention */
interface Mention {
  readonly kind: MentionKind;
  readonly text: string;
  readonly line: number;
  readonly column: number;
}

/** @hime5 mdlct.test.script-mentions.allowed-script */
const ALLOWED_SCRIPT = `\${CLAUDE_SKILL_DIR}/scripts/sweep.ts:*`;

/** @hime5 mdlct.test.script-mentions.frontmatter */
const FRONTMATTER: readonly string[] = [
  "---",
  "name: sweep",
  "description: Use when sweeping",
  `allowed-tools: Bash(node ${ALLOWED_SCRIPT})`,
  "---",
  "",
];

/** @hime5 mdlct.test.script-mentions.allowed-mention */
const ALLOWED_MENTION: Mention = { kind: "word", text: ALLOWED_SCRIPT, line: 4, column: 26 };

/** @hime5 mdlct.test.script-mentions.script */
interface Script {
  readonly path: string;
  readonly placeholder: string;
}

/** @hime5 mdlct.test.script-mentions.scripts */
const SCRIPTS: readonly Script[] = [
  { path: `\${CLAUDE_SKILL_DIR}/scripts/report.ts`, placeholder: "" },
  { path: "<skill directory>/scripts/build.ts", placeholder: "<skill directory>" },
  { path: "scripts/lint.ts", placeholder: "" },
  { path: "./scripts/assert.ts", placeholder: "" },
];

/** @hime5 mdlct.test.script-mentions.linked */
const LINKED = "scripts/linked.ts";

/** @hime5 mdlct.test.script-mentions.title */
const TITLE: readonly string[] = ["# Sweep", ""];

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 mdlct.test.script-mentions.rows */
const ROWS: Readonly<Record<Form, (path: string) => readonly string[]>> = {
  inline: (path) => [`Run \`node ${path} --json\` first.`, ""],
  fence: (path) => ["```sh", `node ${path} out.html`, "```", ""],
  expression: () => ["```yaml", `ref: \${{ github.sha }}`, "```", ""],
  link: () => [`See [the script](${LINKED}) and [the guide](references/guide.md).`, ""],
  prose: () => ["Read scripts/lint.ts before a change.", ""],
};

const rowsOf = ({ form, script }: Block): readonly string[] => ROWS[form](script.path);

const headOf = (plan: Plan): readonly string[] => {
  if (plan.hasFrontmatter) {
    return [...FRONTMATTER, ...TITLE];
  }
  return TITLE;
};

const documentOf = (plan: Plan): string =>
  pipe([...headOf(plan), ...pipe(plan.blocks, Arr.flatMap(rowsOf))], Arr.join("\n"));

const wordAt = (block: Block, line: number, before: string): Mention => ({
  kind: "word",
  text: block.script.path,
  line,
  column: before.length + block.script.placeholder.length + ONE,
});

/** @hime5 mdlct.test.script-mentions.mentioned */
const MENTIONED: Readonly<Record<Form, (block: Block, line: number) => readonly Mention[]>> = {
  inline: (block, line) => [wordAt(block, line, "Run `node ")],
  fence: (block, line) => [wordAt(block, line + ONE, "node ")],
  expression: () => [],
  link: (_block, line) => [{ kind: "link", text: LINKED, line, column: "See ".length + ONE }],
  prose: () => [],
};

const headMentions = (plan: Plan): readonly Mention[] => {
  if (plan.hasFrontmatter) {
    return [ALLOWED_MENTION];
  }
  return [];
};

const mentionsSpec = (plan: Plan): readonly Mention[] => {
  const found: Mention[] = [...headMentions(plan)];
  let line = headOf(plan).length + ONE;
  for (const block of plan.blocks) {
    found.push(...MENTIONED[block.form](block, line));
    line += rowsOf(block).length;
  }
  return [
    ...pipe(
      found,
      Arr.filter(({ kind }) => kind === "word"),
    ),
    ...pipe(
      found,
      Arr.filter(({ kind }) => kind === "link"),
    ),
  ];
};

/** @hime5 mdlct.test.script-mentions.block-arbitrary */
const block = record({
  form: constantFrom<Form[]>("inline", "fence", "expression", "link", "prose"),
  script: constantFrom(...SCRIPTS),
});

/** @hime5 mdlct.test.script-mentions.blocks-arbitrary */
const blocks = array(block, { maxLength: 6 });

oracleProperty({
  id: "mdlct.script-mentions",
  owns: ["src/skill/script-mentions.ts#scriptMentions"],
  law: {
    statement:
      "scriptMentions lists the script words of allowed-tools, inline code and shell blocks in document order, then the links to scripts, each at its line and column, and nothing of prose, workflow expressions or links to other files. The column of a path under a placeholder such as <skill directory> is the one after the placeholder.",
    authority: AUTHORITY,
    limits:
      "Evaluated on documents of up to 6 blocks with one script each, with and without frontmatter.",
  },
  histories: {
    arbitrary: record({ hasFrontmatter: boolean(), blocks }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan: Plan) => mentionsSpec(plan),
  driver: (plan: Plan, observe) => {
    observe(RESULT, scriptMentions(documentOf(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "script mentions and places", observedResult(observations), expected) ?? pass,
});
