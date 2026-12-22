# @r_masseater/textlint-rule-preset-ja

A textlint preset for Japanese prose.

- `no-taigendome` flags a sentence that puts a comma and then ends in a bare noun phrase instead of a predicate. It reads a quotation in 「」 or a work title in 『』 as one noun, so a comma inside the quotation does not split the sentence.
- `no-ni-aru-file` flags a sentence that says where a topic is written by ending with a file and the verb phrase "ni aru". It suggests a verb such as "ni kaite aru" or "wo yomu".

`no-taigendome` reads morphemes with [Lindera](https://github.com/lindera/lindera). The IPADIC dictionary is downloaded from Lindera's GitHub release on first use and kept in the user's cache folder. `@r_masseater/textlint-rule-preset-ja/kuromojin` has the same exports as `kuromojin`, so textlint rules that use kuromojin can run on it.

```sh
vp add -D textlint @r_masseater/textlint-rule-preset-ja sentence-splitter
```

```json
{
  "rules": {
    "@r_masseater/preset-ja": true
  }
}
```

## Core Concepts

- **Preset**: the rules are turned on together as `@r_masseater/preset-ja`.
- **Tokenizer**: Japanese text is split into words by Lindera, also offered in the shape of `kuromojin`.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/textlint-rule-preset-ja": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.
