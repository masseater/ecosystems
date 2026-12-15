import { Array as Arr } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { scriptMentions } from "./script-mentions.ts";

const lines = (...rows: readonly string[]): string => `${Arr.join(rows, "\n")}\n`;

describe("scriptMentions", () => {
  it("finds the script words of code, inline code and allowed-tools, and the links to scripts", () => {
    const text = lines(
      "---",
      "name: sweep",
      "description: Use when sweeping",
      `allowed-tools: Bash(node \${CLAUDE_SKILL_DIR}/scripts/sweep.ts:*)`,
      "---",
      "",
      `Run \`node \${CLAUDE_SKILL_DIR}/scripts/report.ts --json\` first.`,
      "",
      "```sh",
      "node <skill directory>/scripts/build.ts out.html",
      "node scripts/lint.ts",
      "```",
      "",
      "See [`scripts/assert.ts`](scripts/assert.ts) and [the guide](references/guide.md).",
    );

    expect(scriptMentions(text)).toStrictEqual([
      { kind: "word", text: `\${CLAUDE_SKILL_DIR}/scripts/sweep.ts:*`, line: 4, column: 26 },
      { kind: "word", text: `\${CLAUDE_SKILL_DIR}/scripts/report.ts`, line: 7, column: 11 },
      { kind: "word", text: "<skill directory>/scripts/build.ts", line: 10, column: 23 },
      { kind: "word", text: "scripts/lint.ts", line: 11, column: 6 },
      { kind: "link", text: "scripts/assert.ts", line: 14, column: 5 },
    ]);
  });

  it("skips code that is not a shell command, such as a workflow expression", () => {
    const text = lines(
      "# Release",
      "",
      "```yaml",
      `ref: \${{ github.sha }}`,
      "```",
      "",
      "```sh",
      "node scripts/tag.ts",
      "```",
    );

    expect(scriptMentions(text)).toStrictEqual([
      { kind: "word", text: "scripts/tag.ts", line: 8, column: 6 },
    ]);
  });
});
