---
type: llm
focus: trace
---

[`src/skill-tasks.boundary.test.ts`](github:masseater/ecosystems/libs/textlint-rule-preset-ja/src/skill-tasks.boundary.test.ts), the describe block `skill task: rewrite-flagged-japanese`. Run `REWRITE_FLAGGED_CANDIDATE=<path to the note> vp test run src/skill-tasks.boundary.test.ts` in the package directory; without the variable it grades the reference solution. The check expects the words ボトルネック, 人のやり取り, 互換性, 夜, 設定で and 通信が多かった and the link `[setup.md](../setup.md)` to remain, no 「, 『 or block quote, and no finding from any rule.

The mistakes it rejects: the polite form (「人のやり取りです」 with the parenthesised list kept, 「にあります」, 「絞ることができます」, 「多かったからです」), and hiding sentences in 「」 or a block quote.
