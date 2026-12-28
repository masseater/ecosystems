# @r_masseater/textlint-rule-preset-ja

A textlint preset for Japanese prose.

- `no-taigendome` flags a sentence that puts a comma and then ends in a bare noun phrase instead of a predicate. It reads the text in parentheses as a sentence of its own. For nouns that are only listed, in parentheses, a heading or a list item, it offers a middle dot instead of the comma.
- `no-topic-comma` flags a comma right after a topic that is only a noun and its particle.
- `no-koto-ga-dekiru` flags a verb followed by "koto ga dekiru", which the potential form of the verb says in fewer words. "Suru koto ga dekiru" is left to `ja-no-redundant-expression` of `textlint-rule-preset-ja-technical-writing`.
- `no-nowa-karada` flags a sentence that puts its reason last, in the form "no wa ... kara da" or "no wa ... tame da".
- `no-ni-aru-file` flags a sentence that says where a topic is written by ending with a file and the verb phrase "ni aru". It suggests a verb: "mo yomu koto" in a document for an AI, "ni kaite aru" elsewhere.

## Usage

Requires Node.js 26.13.1 or later. In a Vite+ repository, [@r_masseater/vpa-textlint](https://www.npmjs.com/package/@r_masseater/vpa-textlint) takes the preset from `vite.config.ts`.

```sh
vp add -D @r_masseater/vpa @r_masseater/vpa-textlint @r_masseater/textlint-rule-preset-ja sentence-splitter
```

```ts
import { defineConfig } from "@r_masseater/vpa";
import { textlint } from "@r_masseater/vpa-textlint";

export default defineConfig({
  textlint: { rules: { "@r_masseater/preset-ja": true } },
  run: { tasks: { textlint: textlint().task } },
});
```

`vp run textlint` reports each finding as `@r_masseater/ja/<rule>`. `sentence-splitter` is an optional peer because the `/kuromojin` entry does not need it; the preset does.

## Core Concepts

- **Preset**: the rules are turned on together as `@r_masseater/preset-ja`.
- **Tokenizer**: Japanese text is split into words by Lindera, also offered in the shape of `kuromojin`.

## Text the rules read

| Text                                  | `no-ni-aru-file` | The other rules  |
| ------------------------------------- | ---------------- | ---------------- |
| Paragraphs, list items, emphasis      | checked          | checked          |
| Headings                              | not checked      | checked          |
| Block quotes, footnote definitions    | checked          | not checked      |
| Table cells, code blocks, inline code | not checked      | not checked      |
| Text inside 「」 or 『』              | read as text     | read as one noun |

A sentence ends at `。`, `．`, `！` or `？`. Footnote references and link destinations are ignored.

## Dictionary

The rules read morphemes with [Lindera](https://github.com/lindera/lindera). The first sentence that may break a rule downloads the IPADIC dictionary from Lindera's GitHub release and unpacks it into `$XDG_CACHE_HOME/textlint-rule-preset-ja/lindera-ipadic-<lindera version>/`, or `~/.cache/textlint-rule-preset-ja/` when `XDG_CACHE_HOME` is unset. Later runs read that folder. In CI, allow access to `github.com` or restore the folder from a cache keyed on the installed `lindera` version; without either, linting stops with a `DictionaryError` that names the URL.

`@r_masseater/textlint-rule-preset-ja/kuromojin` has the same exports as `kuromojin`, so textlint rules that use kuromojin can run on the same dictionary.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/textlint-rule-preset-ja": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.
