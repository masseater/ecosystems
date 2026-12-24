---
name: define-language
description: Use when a project needs its own small language or a declarative file format that people and agents write by hand, such as definitions of game units, slides, outlines, figures or decks, and every mistake in a file must come back with its line and column; when files that hold only data are TypeScript and must be checked without running them; or when a rule must compare several such files. Covers defineLanguage, checkDraft, readDraft, formatDiagnostic, guideOf and lintPluginOf from @r_masseater/quorvane and runLanguageCli from its cli entry.
---

# define-language

You describe each call of the language with an Effect schema. `checkDraft` then reads a file, called a draft, from its syntax tree and returns its value or every problem in it. Write no parser and no messages about types and names yourself.

## Setup

```sh
vp add @r_masseater/quorvane effect
```

It needs Node.js 26 or later. Put the schemas, the words and the language in one module:

```ts
import { defineLanguage } from "@r_masseater/quorvane";
import { Schema } from "effect";

const Dish = Schema.Struct({
  name: Schema.NonEmptyString,
  price: Schema.Finite.annotate({ description: "yen, with tax" }),
});
const Menu = Schema.Struct({ title: Schema.NonEmptyString, dishes: Schema.NonEmptyArray(Dish) });

export const dish = (written: typeof Dish.Type): typeof Dish.Type => written;
export const menu = (written: typeof Menu.Type): typeof Menu.Type => written;

export const menuLanguage = defineLanguage<typeof Menu.Type>({
  name: "menu",
  from: "./words.ts",
  nodes: { menu: Menu, dish: Dish },
  roots: ["menu"],
  schema: Menu,
  rules: [],
  outputs: {},
});
```

A draft is then a TypeScript file with one import from `from`, one `export default` of a root, and literals, arrays, objects and the calls of `nodes` inside:

```ts
import { dish, menu } from "./words.ts";

export default menu({ title: "Lunch", dishes: [dish({ name: "Soup", price: 600 })] });
```

The words `dish` and `menu` are functions that return their argument. They give the editor its types, and a program may import the draft as well: it gets the value that `checkDraft` returns.

## Core Patterns

### Check drafts in a test

```ts
import { checkDraft, formatDiagnostic } from "@r_masseater/quorvane";
import { Effect } from "effect";

export const problemsIn = async (file: string, source: string): Promise<readonly string[]> => {
  const { diagnostics } = await Effect.runPromise(checkDraft(menuLanguage, source, file));
  return diagnostics.map((found) => formatDiagnostic(file, found));
};
```

Expect an empty list, so that a failure prints every problem. For `prize` in place of `price` these are:

```text
lunch.ts:3:48 menu/schema dishes.0.price: Missing key
lunch.ts:3:69 menu/schema dishes.0.prize: this key does not exist here. Did you mean 'price'?
```

Where the value itself is wanted, `readDraft` gives it or fails with all problems in one error.

### Let one place take several calls

Give each call a `Schema.TaggedStruct` and join them with `Schema.Union`. A draft writes `circle({ … })`, and the name of the call becomes the `_tag` of the value. Such a word returns `{ _tag: "circle", ...written }`.

### Say what a schema cannot say

A rule gets the decoded value and returns the path of each wrong value:

```ts
const ownNames = {
  name: "own-names",
  describe: "every dish has its own name",
  check: ({ dishes }: typeof Menu.Type) =>
    dishes.flatMap(({ name }, index) =>
      dishes.findIndex((other) => other.name === name) < index
        ? [{ path: ["dishes", index, "name"], message: `"${name}" is already on the menu` }]
        : [],
    ),
};
```

`describe` goes into the guide, so write it as an instruction to the author of a draft.

### Compare several drafts

A rule sees one draft. Check each file, run the comparison on the values, and turn each path into a place with `positionOf` of the file it belongs to:

```ts
const checked = await Effect.runPromise(checkDraft(menuLanguage, source, file));
const { line, column } = checked.positionOf(["dishes", 0, "name"]);
```

### Tell an agent how to write a draft

`guideOf(language)` is an Effect with the whole description: the forms, the JSON Schema of each call and the rules. Put it in front of the agent before the first draft. Put units and meanings into the schemas with `annotate({ description })`, because they reach the guide from there.

### Show problems elsewhere

- Oxlint: `export default lintPluginOf(menuLanguage)` in a file, that file in `jsPlugins`, and the rule `menu/draft`.
- A command: `runLanguageCli(menuLanguage, "1.0.0")` from `@r_masseater/quorvane/cli` reads the arguments `check <file>`, `render <output> <file>` for each entry of `outputs`, and a third subcommand that prints the text of `guideOf`. It also needs `@r_masseater/node-repo` and its peer dependencies.

## Common Mistakes

### Critical: Importing a draft to check it

`Schema.decodeUnknownSync(Menu)((await import(file)).default)` runs whatever the file holds, and its error names a path without a line. Read the text of the file and give it to `checkDraft`.

### HIGH: A rule that points at the whole draft

`path: []` puts the problem at the first brace of the draft, and the reader has to search the file. Return the path down to the value that must change, with array positions as numbers.

### MEDIUM: A check that only Oxlint runs

A comment in the draft can turn an Oxlint rule off. Run `checkDraft` or the command in CI too. They report such a comment as a problem.

## Completion

- A draft with a mistyped key and a draft that breaks each rule are reported at the line and column of that key or value.
- A correct draft gives no problem, and its value equals the default export of the file.

## 出典

- [README](../../README.md)
- [the language](../../src/language/index.ts), [the check](../../src/draft/index.ts), [the forms that a draft may use](../../src/draft/read.ts)
- [the command](../../src/cli/index.ts), [the Oxlint plugin](../../src/lint-plugin/index.ts)
- [the task check](../../tests/skills/define-language/task.md)
