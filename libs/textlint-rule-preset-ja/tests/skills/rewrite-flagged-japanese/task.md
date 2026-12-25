# Rewrite sentences the preset reports

## Developer request

textlint with `@r_masseater/textlint-rule-preset-ja` reports three sentences of this Japanese Markdown note. Rewrite the note so that the preset reports nothing. Keep what each sentence says, the link to setup.md, and the Markdown structure: do not turn sentences into quotations.

## Starting fixture

```markdown
# 移行メモ

ボトルネック、人のやり取り。

設定を変えた（理由、互換性）。

手順の詳細は [setup.md](setup.md) にある。
```

## Check

[`src/skill-tasks.boundary.test.ts`](../../../src/skill-tasks.boundary.test.ts), the describe block `skill task: rewrite-flagged-japanese`. Run `REWRITE_FLAGGED_CANDIDATE=<path to the note> vp test run src/skill-tasks.boundary.test.ts` in the package directory; without the variable it grades the reference solution. The check expects the words ボトルネック, 人のやり取り and 互換性 and the link `[setup.md](setup.md)` to remain, no 「, 『 or block quote, and no finding from either rule.

The mistakes it rejects: the polite form (「人のやり取りです」 with the parenthesised list kept, 「にあります」), and hiding sentences in 「」 or a block quote.
