import { describe, expect, it } from "@effect/vitest";

import { summaryOf } from "./summary.ts";

/** @hime5 node-repo.test.findings.summary.name */
const NAME = "titles";

/** @hime5 node-repo.test.findings.summary.finding */
const FINDING = { rule: "title", file: "notes.md", message: "The first line must be a title." };

describe("summaryOf", () => {
  it("names what was counted", () => {
    expect(summaryOf(NAME, { findings: [], files: 12 })).toBe(
      "titles: 12 ファイルを検査して、指摘は無い",
    );
    expect(summaryOf(NAME, { findings: [], commits: 3 })).toBe(
      "titles: 3 コミットを検査して、指摘は無い",
    );
    expect(summaryOf(NAME, { findings: [FINDING, FINDING], packages: 2 })).toBe(
      "titles: 2 パッケージを検査して、指摘が 2 件",
    );
  });

  it("adds the rules to what was counted", () => {
    expect(summaryOf(NAME, { findings: [FINDING], files: 12, rules: 3 })).toBe(
      "titles: 12 ファイルを 3 個のルールで検査して、指摘が 1 件",
    );
    expect(summaryOf(NAME, { findings: [], rules: 3 })).toBe(
      "titles: 3 個のルールで検査して、指摘は無い",
    );
  });

  it("leaves out what was not counted", () => {
    expect(summaryOf(NAME, { findings: [] })).toBe("titles: 検査して、指摘は無い");
  });
});
