---
name: rewrite-flagged-japanese
description: Use when textlint reports @r_masseater/ja/no-taigendome or @r_masseater/ja/no-ni-aru-file (messages about 体言止め, 短い主題 or 「〜は〜にある」), or when writing Japanese docs, notes or slides that must pass @r_masseater/textlint-rule-preset-ja. Explains what each rule matches, how to rewrite the sentence so it keeps its meaning, and which edits only move the problem or hide it. For installing or configuring the preset, use configure-japanese-preset.
---

# rewrite-flagged-japanese

Each finding covers one whole sentence. Rewrite that sentence, run textlint again on the same file, and repeat until it reports nothing. Keep every fact, file name and link the sentence held.

## Core Patterns

### Give a 体言止め sentence a predicate

`no-taigendome` reports a sentence that contains a comma (`、` or `，`) and whose last word, after trailing punctuation and closing quotes are removed, is a noun. Turn the listing into a sentence with a subject and a predicate.

```markdown
<!-- reported -->

ボトルネック、人のやり取り。

## 課題、速度

<!-- passes -->

ボトルネックは人のやり取りだった。

## 速度が課題になる
```

A sentence that ends with a verb, an adjective or an auxiliary such as だ or です passes, and so does a sentence without a comma or one that ends in a comma.

### Rewrite the inside of parentheses as well

The text inside `()` or `（）` is checked as its own sentence, so a comma list there is reported even when the outer sentence is fine. Move the reason into the sentence:

```markdown
<!-- reported -->

設定を変えた（理由、互換性）。

<!-- passes -->

互換性を保つために設定を変えた。
```

### Name the action instead of 「にある」

`no-ni-aru-file` reports a sentence whose last clause has a topic marked by は and ends with a file name, a backquoted file name or a Markdown link to a file, followed by にある or にあります. Say what the reader does with the file or what the file does:

```markdown
<!-- reported -->

手順の詳細は [setup.md](setup.md) にある。
設定は `config/app.json` にあります。

<!-- passes -->

手順の詳細は [setup.md](setup.md) に書いてある。
手順の詳細は [setup.md](setup.md) を読む。
設定は `config/app.json` で決める。
```

A directory (`src/`), a domain, a web URL and a sentence where the file itself is the topic (「`foo.ts` の定義は `bar.ts` にある」) are not reported.

### Drop the comma after a short topic on slides

In `.js`, `.jsx`, `.ts` and `.tsx` files, a sentence that opens with nouns, a topic particle and a comma (「人は、考える。」「厚生労働省は、偽装請負を説明した。」) is reported with a message about 短い主題. Remove that comma: 「人は考える。」

## Common Mistakes

### HIGH: Switching to the polite form

「〜にあります」 is matched as well as 「〜にある」, and 「ボトルネック、人のやり取りです」 only fixes one sentence while 「（理由、互換性）」 next to it stays reported. Change the verb, not the politeness level.

### HIGH: Hiding the sentence in a quotation

Wrapping the sentence in 「」 or 『』, or turning it into a `>` block quote, makes `no-taigendome` treat it as cited text and stop reporting it. The sentence is still a noun list. Quote only what someone else wrote.

### MEDIUM: Appending a particle to silence the rule

「課題、速度など。」 passes because など is not a noun, but it is still a noun list. Write the predicate the reader needs.

### MEDIUM: Rewording without the file

Deleting the file name or link to escape `no-ni-aru-file` loses the pointer the sentence existed for. Keep the reference and change only the verb.

## Completion

Run textlint on the edited files. The task is done when no `@r_masseater/ja/*` finding remains, every file name and link of the original text is still present, and no sentence was moved into 「」, 『』 or a block quote to pass.

## 出典

- [no-taigendome](../../src/check-taigendome/no-taigendome.ts) and [its tests](../../src/check-taigendome/no-taigendome.boundary.test.ts)
- [no-ni-aru-file](../../src/check-ni-aru-file/no-ni-aru-file.ts) and [its tests](../../src/check-ni-aru-file/no-ni-aru-file.boundary.test.ts)
- [sentence splitting](../../src/sentences/sentences.ts)
- [task check](../../src/skill-tasks.boundary.test.ts)
