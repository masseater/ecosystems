import { Array as Arr } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { findingsOf } from "./yomiyasu.ts";

const LIST_ITEMS = 20;
const LISTED = Arr.join(
  Arr.makeBy(
    LIST_ITEMS,
    (index) => `- 項目${index}について、手元で動かすための設定を一つずつ書いておく`,
  ),
  "\n",
);
const rulesOf = (filePath: string): readonly string[] =>
  Arr.map(findingsOf(filePath)(`# 手順\n\n${LISTED}\n`), (finding) => finding.rule);

describe("findingsOf", () => {
  test.each(["README.md", "apps/web/README.md", "docs/readme.ja.md"])(
    "treats %s as a manual",
    (filePath) => {
      expect(rulesOf(filePath)).not.toContain("excess_list");
    },
  );

  test.each([
    "skills/build/usecases/deploy.md",
    "plugins/tools/skills/build/usecases/deploy/check.md",
  ])("treats %s as a procedure", (filePath) => {
    expect(rulesOf(filePath)).not.toContain("excess_list");
  });

  test.each(["docs/design.md", "AGENTS.md", "", "docs/usecases.md"])(
    "keeps excess_list for %s",
    (filePath) => {
      expect(rulesOf(filePath)).toContain("excess_list");
    },
  );

  test("does not count a list of nothing but links, such as the sources of a skill", () => {
    const sources = Arr.join(
      Arr.makeBy(
        LIST_ITEMS,
        (index) =>
          `- <https://web.archive.org/web/20260101000000/https://example.com/articles/${index}/a-long-title>`,
      ),
      "\n",
    );
    const prose = Arr.join(
      Arr.makeBy(LIST_ITEMS, () => "アプリの画面を作るときに、利用者が迷わない配置を選ぶ。"),
      "",
    );
    const text = `# 画面\n\n${prose}\n\n## 出典\n\n${sources}\n`;

    expect(Arr.map(findingsOf("docs/design.md")(text), (finding) => finding.rule)).not.toContain(
      "excess_list",
    );
  });
});
