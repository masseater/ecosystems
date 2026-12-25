---
name: rewrite-flagged-japanese
description: Use when textlint reports a rule of @r_masseater/ja (no-taigendome, no-topic-comma, no-koto-ga-dekiru, no-nowa-karada or no-ni-aru-file, with messages about 体言止め, 中黒, 短い主題, 「〜ことができる」, 「〜のは〜からだ」 or 「〜は〜にある」), or when writing Japanese docs or notes that must pass @r_masseater/textlint-rule-preset-ja. Explains what each rule matches, how to rewrite the sentence so it keeps its meaning, and which edits only move the problem or hide it.
---

# rewrite-flagged-japanese

Each finding covers one whole sentence. Rewrite that sentence, run textlint again on the same file, and repeat until it reports nothing. Keep every fact, file name and link the sentence held.

## Core Patterns

### Give a 体言止め sentence a predicate

`no-taigendome` reports a sentence that contains a comma (`、` or `，`) and whose last word, after trailing punctuation and closing quotes are removed, is a noun. Turn the listing into a sentence with a subject and a predicate.

```markdown
<!-- reported -->

ボトルネック、人のやり取り。

- 依存は 1 つ、設定は 0 件

<!-- passes -->

ボトルネックは人のやり取りだった。

- 依存は 1 つで、設定は要らない
```

A sentence that ends with a verb, an adjective or an auxiliary such as だ or です passes, and so does a sentence without a comma or one that ends in a comma.

### Separate listed nouns with a middle dot

The text inside `()` or `（）` is checked as its own sentence, so a comma list there is reported even when the outer sentence is fine. A message that offers 中黒 is about nouns listed in parentheses, a heading or a list item. Put `・` between nouns of the same kind; when one noun explains the other, write the relation out.

```markdown
<!-- reported -->

必要な項目（名前、版、説明）を書く。

設定を変えた（理由、互換性）。

<!-- passes -->

必要な項目（名前・版・説明）を書く。

互換性を保つために設定を変えた。
```

### Drop the comma after a short topic

`no-topic-comma` reports a sentence that opens with nouns, a topic particle and a comma. Remove that comma; when the sentence is then hard to read, put a comma at the end of its first clause or split the sentence.

```markdown
<!-- reported -->

ビルドは、各パッケージを依存の順に並列で動かす。

<!-- passes -->

ビルドは各パッケージを依存の順に並列で動かす。
```

### Use the potential form instead of 「ことができる」

`no-koto-ga-dekiru` reports a verb followed by ことができる in any form. Turn the verb into its potential form, or name what happens.

```markdown
<!-- reported -->

設定で対象を絞ることができる。

シグネチャから依存関係を知ることができる。

<!-- passes -->

設定で対象を絞れる。

シグネチャから依存関係が分かる。
```

### Put the reason first

`no-nowa-karada` reports a sentence whose topic is 「〜のは」 and that ends with 「〜からだ」 or 「〜ためだ」. State the reason, then the result.

```markdown
<!-- reported -->

遅いのは通信が多いからだ。

値を置いたのは、手を止めないようにするためだった。

<!-- passes -->

通信が多いので遅い。

手を止めないように値を置いた。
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

## Common Mistakes

### HIGH: Switching to the polite form

「にあります」, 「ことができます」 and 「からです」 are matched as well as the plain forms, and 「ボトルネック、人のやり取りです」 only fixes one sentence while 「（理由、互換性）」 next to it stays reported. Change the wording, not the politeness level.

### HIGH: Hiding the sentence in a quotation

Wrapping the sentence in 「」 or 『』, or turning it into a `>` block quote, makes every rule except `no-ni-aru-file` treat it as cited text and stop reporting it. The sentence is still the same. Quote only what someone else wrote.

### MEDIUM: Appending a particle to silence the rule

「課題、速度など。」 passes because など is not a noun, but it is still a noun list. Write the predicate the reader needs.

### MEDIUM: Rewording without the file

Deleting the file name or link to escape `no-ni-aru-file` loses the pointer the sentence existed for. Keep the reference and change only the verb.

## Completion

Run textlint on the edited files. The task is done when no `@r_masseater/ja/*` finding remains, every file name and link of the original text is still present, and no sentence was moved into 「」, 『』 or a block quote to pass.

## 出典

- [no-taigendome](../../src/check-taigendome/no-taigendome.ts) and [its tests](../../src/check-taigendome/no-taigendome.boundary.test.ts)
- [no-topic-comma](../../src/check-topic-comma/no-topic-comma.ts) and [its tests](../../src/check-topic-comma/no-topic-comma.boundary.test.ts)
- [no-koto-ga-dekiru](../../src/check-koto-ga-dekiru/no-koto-ga-dekiru.ts) and [its tests](../../src/check-koto-ga-dekiru/no-koto-ga-dekiru.boundary.test.ts)
- [no-nowa-karada](../../src/check-nowa-karada/no-nowa-karada.ts) and [its tests](../../src/check-nowa-karada/no-nowa-karada.boundary.test.ts)
- [no-ni-aru-file](../../src/check-ni-aru-file/no-ni-aru-file.ts) and [its tests](../../src/check-ni-aru-file/no-ni-aru-file.boundary.test.ts)
- [sentence splitting](../../src/sentences/sentences.ts)
- [task check](../../src/skill-tasks.boundary.test.ts)
