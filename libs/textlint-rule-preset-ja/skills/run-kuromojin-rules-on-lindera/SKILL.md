---
name: run-kuromojin-rules-on-lindera
description: Use when Japanese textlint rules that depend on kuromojin (for example rules of textlint-rule-preset-ja-technical-writing) should tokenize with the Lindera tokenizer of @r_masseater/textlint-rule-preset-ja instead, or when other Node.js code or textlint rule needs Japanese morphemes in kuromoji's token shape. Covers the @r_masseater/textlint-rule-preset-ja/kuromojin entry (tokenize, getTokenizer), redirecting require("kuromojin") with a Node.js module hook preloaded by --import, and the dictionary download on first use.
---

# run-kuromojin-rules-on-lindera

`@r_masseater/textlint-rule-preset-ja/kuromojin` exports `tokenize` and `getTokenizer` with kuromojin's token fields (`surface_form`, `pos`, `pos_detail_1` to `pos_detail_3`, `conjugated_type`, `conjugated_form`, `basic_form`, `reading`, `pronunciation`, `word_position`, `word_id`, `word_type`), computed by Lindera with the IPADIC dictionary. Rules written for kuromojin run on it unchanged once `kuromojin` resolves to it.

## Setup

Install the package and its required peers in the project that runs textlint. Node.js 26.13.1 or later is required; this entry does not need `sentence-splitter`.

```sh
npm install --save-dev @r_masseater/textlint-rule-preset-ja effect @effect/platform-node-shared
```

The first call downloads the IPADIC dictionary from Lindera's GitHub release into `$XDG_CACHE_HOME/textlint-rule-preset-ja/` (or `~/.cache/textlint-rule-preset-ja/`). Without network and cache that call rejects with an `HttpClientError`; inside textlint it surfaces as `TypeError: Cannot set property message of HttpClientError which has only a getter`.

## Core Patterns

### Redirect kuromojin for the textlint CLI

Save this module in the project, next to its `package.json`:

```js
// kuromojin-on-lindera.mjs
import { registerHooks } from "node:module";

const onLindera = import.meta.resolve("@r_masseater/textlint-rule-preset-ja/kuromojin");

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "kuromojin"
      ? { url: onLindera, shortCircuit: true }
      : nextResolve(specifier, context),
});
```

Preload it so the hook exists before textlint loads any rule:

```sh
node --import ./kuromojin-on-lindera.mjs node_modules/textlint/bin/textlint.js docs/
# or, for any command that starts Node.js
NODE_OPTIONS="--import ./kuromojin-on-lindera.mjs" npx textlint docs/
```

`import.meta.resolve` runs in the hook's own file, so the package is found from the project even when the rule sits in a folder that cannot see it (pnpm's store). The hook answers with that URL for both `require("kuromojin")` and `import "kuromojin"`.

### Tokenize in your own code

```ts
import { getTokenizer, tokenize } from "@r_masseater/textlint-rule-preset-ja/kuromojin";
import type { KuromojiToken } from "@r_masseater/textlint-rule-preset-ja/kuromojin";

const tokens: readonly KuromojiToken[] = await tokenize("すもももももももものうち");
console.log(tokens.map((token) => token.surface_form));

const tokenizer = await getTokenizer();
const last = tokenizer.tokenizeForSentence("走らない").at(-1);
console.log(last?.conjugated_type);
```

Expected output: `[ 'すもも', 'も', 'もも', 'も', 'もも', 'の', 'うち' ]`, then `特殊・ナイ`. `tokenize` and `getTokenizer` return promises; `tokenizer.tokenize` and `tokenizer.tokenizeForSentence` are synchronous and identical. Neither function takes options: kuromojin's `dicPath` and similar options have no effect.

Differences from kuromoji to account for in rule logic:

- `word_position` is 1-based and counted in UTF-16 code units.
- Whitespace is kept as its own token (`pos_detail_1` is `空白`).
- An unknown word has `word_type: "UNKNOWN"`, `basic_form: "*"` and no `reading` or `pronunciation` keys at all.
- Results are cached per input string; treat the returned arrays as read-only.

## Common Mistakes

### HIGH: Passing a new parentURL to nextResolve

```js
specifier === "kuromojin"
  ? nextResolve("@r_masseater/textlint-rule-preset-ja/kuromojin", {
      ...context,
      parentURL: import.meta.url,
    })
  : nextResolve(specifier, context);
```

For `require()`, Node.js resolves from the requiring module and ignores the changed `parentURL`, so a CommonJS rule fails with `Cannot find module '@r_masseater/textlint-rule-preset-ja/kuromojin'`. It only appears to work where the package manager hoists the package next to the rule. Resolve the URL with `import.meta.resolve` in the hook file and return it with `shortCircuit: true`.

### HIGH: Pointing kuromojin at the package root

Resolving `@r_masseater/textlint-rule-preset-ja` (without `/kuromojin`) hands the rule the textlint preset, and the rule fails with `tokenize is not a function`. Use the `/kuromojin` subpath.

### HIGH: Registering the hook after the rules are loaded

A hook only affects resolutions that happen after `registerHooks` runs. Calling it in the same module that statically imports a rule, or after textlint has loaded its configuration, leaves the rule on kuromojin (or failing when kuromojin is not installed). Register it in a module passed to `--import`, or call it before the first `require` or dynamic `import` of a rule.

## Completion

Run textlint with the hook on a file that a kuromojin rule reports. The finding must still appear, and with `node --import ./kuromojin-on-lindera.mjs -e 'console.log(require.resolve("kuromojin"))'` from the project folder the printed path must be the package's own entry (`dist/kuromojin.mjs` of `@r_masseater/textlint-rule-preset-ja`), not a file of `node_modules/kuromojin`. If a rule fails with `Cannot find module`, check the hook against the mistakes above.

## 出典

- [kuromojin entry](../../src/kuromojin.ts)
- [tokenizer](../../src/morphemes/tokenize.ts) and [its tests](../../src/kuromojin.test.ts)
- [dictionary download](../../src/morphemes/dictionary.ts)
- [package.json](../../package.json)
- [task check](../../src/skill-tasks.test.ts)
