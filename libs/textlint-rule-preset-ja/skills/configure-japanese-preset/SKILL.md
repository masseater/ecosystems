---
name: configure-japanese-preset
description: Use when adding masseater's Japanese writing checks (@r_masseater/textlint-rule-preset-ja) to a project's textlint setup, switching one of its rules off, running it in CI, or finding out why the preset reports nothing, crashes on its first run, or skips some text. Covers installation and peer dependencies, the .textlintrc preset key, per-rule options, the dictionary download and its cache, and which Markdown and JS/TS text the rules read. For rewriting the sentences it reports, use rewrite-flagged-japanese.
---

# configure-japanese-preset

The preset holds two rules: `no-taigendome` (a sentence that ends in a bare noun after a comma) and `no-ni-aru-file` (「〜は [file] にある」). To rewrite what they report, use <skill:@r_masseater/textlint-rule-preset-ja#rewrite-flagged-japanese>.

## Setup

1. Install textlint, the preset and every package the preset imports. Node.js 26.13.1 or later is required.

   ```sh
   vp add -D textlint @r_masseater/textlint-rule-preset-ja sentence-splitter effect @effect/platform-node-shared @effect/sql-sqlite-node
   ```

   `sentence-splitter` is marked optional only because the `/kuromojin` entry does not need it; the preset entry imports it, so it must be installed. `effect` and `@effect/platform-node-shared` (`^4.2.0`) and `@effect/sql-sqlite-node` (`^4.1.0`) are required peers.

2. Turn the preset on in `.textlintrc.json` under the key `@r_masseater/preset-ja`:

   ```json
   {
     "rules": {
       "@r_masseater/preset-ja": true
     }
   }
   ```

3. Check it with a file that breaks both rules:

   ```sh
   printf 'ボトルネック、人のやり取り。\n\n詳細は README.md にある。\n' > preset-check.md
   vp exec textlint preset-check.md
   ```

   Expect two errors, reported as `@r_masseater/ja/no-taigendome` on line 1 and `@r_masseater/ja/no-ni-aru-file` on line 3. If textlint prints `No rules found, textlint hasn’t done anything`, the preset key is wrong (see Common Mistakes). Delete the file afterwards.

## Core Patterns

### Switch off one rule of the preset

Give the preset an object and set the rule to `false` inside it. The rule names inside the object have no prefix.

```json
{
  "rules": {
    "@r_masseater/preset-ja": {
      "no-ni-aru-file": false
    }
  }
}
```

Neither rule takes options; `true` and `false` are the only values that matter. Reported messages carry the IDs `@r_masseater/ja/no-taigendome` and `@r_masseater/ja/no-ni-aru-file`.

### Know which text is read

| Text                                  | `no-taigendome`  | `no-ni-aru-file`      |
| ------------------------------------- | ---------------- | --------------------- |
| Paragraphs, list items, emphasis      | checked          | checked               |
| Headings                              | checked          | not checked           |
| Block quotes, footnote definitions    | not checked      | checked as paragraphs |
| Table cells, code blocks, inline code | not checked      | not checked           |
| Text inside 「」 or 『』              | read as one noun | read as text          |

A sentence ends at `。`, `．`, `！` or `？`. `no-taigendome` also checks the text inside `()` or `（）` as a separate sentence, and ignores footnote references and link destinations.

### Check JavaScript or TypeScript files such as slides

When the linted file path ends in `.js`, `.jsx`, `.ts` or `.tsx`, `no-taigendome` also reads string nodes outside paragraphs and headings and adds a second check: a short topic followed by a comma, such as 「人は、考える。」, is reported with a message about 短い主題. That check never runs on Markdown. textlint only lints these files through a plugin that handles the extension; without one it stops with `Not found available plugin for .tsx`.

### Run it in CI or offline

A rule loads the Lindera IPADIC dictionary at the first sentence it cannot rule out by its characters: one with `、` or `，` for `no-taigendome`, one with にあ for `no-ni-aru-file`. The first load downloads the dictionary from Lindera's GitHub release and unpacks it into `$XDG_CACHE_HOME/textlint-rule-preset-ja/lindera-ipadic-<lindera version>/` (or `~/.cache/...` when `XDG_CACHE_HOME` is unset). Later runs read the cache. In CI, either allow access to `github.com` or restore that folder from a cache keyed on the installed `lindera` version.

## Common Mistakes

### HIGH: Switching a rule off with a top-level key

Wrong:

```json
{
  "rules": {
    "@r_masseater/preset-ja": true,
    "@r_masseater/preset-ja/no-ni-aru-file": false
  }
}
```

textlint ignores the second key and keeps reporting `@r_masseater/ja/no-ni-aru-file`. Put `"no-ni-aru-file": false` inside the preset's object as shown above.

### HIGH: Writing the preset key without the scope

`"preset-ja": true` or `"textlint-rule-preset-ja": true` do not name this package. The textlint CLI prints `No rules found, textlint hasn’t done anything` and still exits with 0, and `loadTextlintrc` from the `textlint` API returns no rules without throwing, so CI passes while nothing is checked. Use `@r_masseater/preset-ja` (the full name `@r_masseater/textlint-rule-preset-ja` also works) and confirm with the check in Setup.

### HIGH: First run without network or cache

With no cached dictionary and no network, linting stops with `DictionaryError: could not download https://github.com/lindera/lindera/releases/download/...`. Allow the download once or restore the cache folder described above. A process that stays up, such as an editor's language server, tries the download again at the next lint.

### MEDIUM: Leaving out sentence-splitter

pnpm does not install optional peers, so `vp add @r_masseater/textlint-rule-preset-ja` alone leaves `sentence-splitter` missing, and loading the preset fails because the built preset entry imports `sentence-splitter`. Install it next to the preset.

### MEDIUM: Expecting quoted text to be checked

A comma inside 「」 or 『』, a block quote and a footnote definition are treated as cited text by `no-taigendome`. That is intended: the rule judges the author's own sentences. Do not report it as a bug.

## Completion

The task is done when the check file from Setup produces exactly the findings the configuration allows (both IDs with `true`, only the remaining ID when one rule is off) and the run did not print `No rules found`. If it crashes on the first run, fix network access or the cache before changing the configuration.

## 出典

- [README](../../README.md)
- [package.json](../../package.json)
- [preset entry](../../src/index.ts)
- [no-taigendome](../../src/check-taigendome/no-taigendome.ts) and [its tests](../../src/check-taigendome/no-taigendome.boundary.test.ts)
- [no-ni-aru-file](../../src/check-ni-aru-file/no-ni-aru-file.ts)
- [sentence splitting](../../src/sentences/sentences.ts)
- [dictionary download](../../src/morphemes/dictionary.ts)
- [task check](../../src/skill-tasks.boundary.test.ts)
