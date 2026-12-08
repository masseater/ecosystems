import { Array as Arr, String as Str, pipe } from "effect";

import { FAMILY, casesOf } from "#/bench/index.ts";
import type { Context, Tool } from "#/bench/index.ts";
import { linesOf, matching } from "#/findings.ts";

/**
 * Shell prefix that passes every Markdown file git tracks to a linter command.
 * @hime5 lint-bench.markdown.tracked-files
 */
const MARKDOWN = "git ls-files -z '*.md' | xargs -0";

/**
 * What the Markdown linters are compared on, shown in the benchmark report.
 * @hime5 lint-bench.markdown.scope
 */
const SCOPE = "Markdown files git tracks, markdownlint's default rules";

/** Reads the file, line and markdownlint rule of each finding from y8 output. */
const y8Lines = matching(/^(?<path>\S+?):(?<line>\d+)(?::\d+)? \w+ markdownlint\/(?<rule>MD\d+) /u);

/** Reads the file, line and rule of each finding from markdownlint-cli2 output. */
const markdownlintLines = matching(
  /^(?<path>\S+?):(?<line>\d+)(?::\d+)? (?:error|warning) (?<rule>MD\d+)\//u,
);

/** Reads the file, line and rule of each finding from the concise output of rumdl. */
const rumdlLines = matching(/^(?<path>\S+?):(?<line>\d+):\d+: \[(?<rule>MD\d+)\]/u);

/**
 * Reads the file, line and rule of each remark-lint warning once its message lines carry the file
 * path.
 */
const remarkMessages = matching(
  /^(?<path>\S+) (?<line>\d+):\d+(?:-\d+:\d+)?\s+(?:warning|error)\s.*\s(?<rule>\S+)\s+remark-lint$/u,
);

/**
 * Prefixes one remark message line with the file it belongs to, since remark prints the path only
 * once above its messages.
 */
const withPath =
  (path: string) =>
  (message: string): string =>
    `${path} ${Str.trim(message)}`;

/** Puts the file path in front of every message remark printed under it, one per line. */
const joinedWith =
  (path: string) =>
  (messages: readonly string[]): string =>
    pipe(messages, Arr.map(withPath(path)), Arr.join("\n"));

/**
 * Result for a remark output block with no lines, which reports nothing.
 * @hime5 lint-bench.markdown.no-findings
 */
const NO_FINDINGS: readonly string[] = [];

/** Turns one block of remark output, a path followed by its messages, into finding keys. */
const remarkFile = (block: string): readonly string[] =>
  Arr.match(linesOf(block), {
    onEmpty: () => NO_FINDINGS,
    onNonEmpty: ([path, ...messages]) => remarkMessages(joinedWith(path)(messages)),
  });

/**
 * Splits remark output into its per-file blocks at blank lines and collects the finding keys of all
 * of them.
 */
const remarkFindings = (text: string): readonly string[] =>
  pipe(Str.split(text, /\n\s*\n/u), Arr.flatMap(remarkFile));

/**
 * Config files written for the benchmark so remark runs its recommended preset and markdownlint its
 * default rules.
 * @hime5 lint-bench.markdown.config-files
 */
export const markdownConfig = {
  "remarkrc.json": '{"plugins":["remark-preset-lint-recommended"]}',
  "markdownlint.json": "{}",
};

/** Path of a command installed into the benchmark's npm prefix. */
const npmBin = (context: Context, name: string): string => `${context.npm}/.bin/${name}`;

/**
 * The Markdown linters compared in the benchmark, with how each is run and how its findings are
 * read.
 * @hime5 lint-bench.markdown.tools
 */
const TOOLS: readonly Tool[] = [
  {
    tool: "y8",
    version: "workspace",
    own: true,
    scope: SCOPE,
    command: (context) => `node ${context.bins["y8"] ?? ""}`,
    caches: (context) => [`${context.corpus}/node_modules/.cache/y8`],
    files: () => ({ "vite.config.mts": "export default { y8: {} };\n" }),
    findings: y8Lines,
    keys: "markdownlint",
  },
  {
    tool: "markdownlint-cli2",
    version: "0.24.1",
    own: false,
    scope: SCOPE,
    command: (context) =>
      `${MARKDOWN} ${npmBin(context, "markdownlint-cli2")} --config ${context.config["markdownlint.json"] ?? ""} 2>&1`,
    findings: markdownlintLines,
    keys: "markdownlint",
  },
  {
    tool: "rumdl",
    version: "0.3.4",
    own: false,
    scope: SCOPE,
    command: () => `${MARKDOWN} rumdl check --no-config --output-format concise`,
    caches: (context) => [`${context.corpus}/.rumdl_cache`],
    findings: rumdlLines,
    keys: "markdownlint",
  },
  {
    tool: "remark-lint",
    version: "remark-cli 12.0.1, remark-preset-lint-recommended 7.0.1",
    own: false,
    scope: "Markdown files git tracks, remark-preset-lint-recommended",
    command: (context) =>
      `${MARKDOWN} ${npmBin(context, "remark")} --rc-path ${context.config["remarkrc.json"] ?? ""} --no-stdout --quiet --no-color 2>&1 >/dev/null`,
    findings: remarkFindings,
  },
];

/**
 * Benchmark cases that run each Markdown linter over the corpora.
 * @hime5 lint-bench.markdown.cases
 */
export const markdownCases = casesOf(FAMILY.markdown)(TOOLS);
