# @r_masseater/quorvane

Turns Effect schemas into a small language that people and agents write as TypeScript files.

```ts
import { dish, menu } from "./words.ts";

export default menu({
  title: "Lunch",
  dishes: [dish({ name: "Soup", prize: 600 })],
});
```

```text
lunch.ts:5:12 menu/schema dishes.0.price: Missing key
lunch.ts:5:33 menu/schema dishes.0.prize: this key does not exist here. Did you mean 'price'?
```

An agent writes TypeScript well and corrects it from an error with a line and a column. A file of a quorvane language is TypeScript with only literals, arrays, objects and the calls that you define. It is parsed and never run, so checking a file from an agent executes nothing that it wrote.

```sh
vp add @r_masseater/quorvane effect
```

It requires Node.js 26 or later.

```ts
import { checkDraft, defineLanguage, formatDiagnostic } from "@r_masseater/quorvane";
import { Effect, Schema } from "effect";

const Dish = Schema.Struct({ name: Schema.NonEmptyString, price: Schema.Finite });
const Menu = Schema.Struct({ title: Schema.NonEmptyString, dishes: Schema.NonEmptyArray(Dish) });

export const menuLanguage = defineLanguage<typeof Menu.Type>({
  name: "menu",
  from: "./words.ts",
  nodes: { menu: Menu, dish: Dish },
  roots: ["menu"],
  schema: Menu,
  rules: [],
  outputs: {},
});

export const problemsIn = async (file: string, source: string): Promise<readonly string[]> => {
  const { diagnostics } = await Effect.runPromise(checkDraft(menuLanguage, source, file));
  return diagnostics.map((found) => formatDiagnostic(file, found));
};
```

## Core Concepts

- **Draft**: a file written in the language: one import, one `export default` of a call, and values inside it.
- **Node**: a call that a draft may use, with the schema of its one argument.
- **Rule**: a check that no schema can express, such as "every name is used once". It returns the path of each wrong value, and the draft turns that path into a line and a column.
- **Output**: a function from the value of a draft to text, such as HTML.
- **Guide**: the text of `guideOf` that tells an agent how to write a draft. It is made from the schemas and rules, so it cannot fall behind them.

## Where the check runs

| Place            | What to write                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| Code and tests   | `checkDraft` gives every problem and the value. `readDraft` gives the value or fails with one error. |
| Oxlint           | `export default lintPluginOf(language)` in a file that `jsPlugins` names                             |
| The command line | `runLanguageCli(language, version)` from `@r_masseater/quorvane/cli`                                 |

The command has `check`, `render` and `guide`. It also needs `@r_masseater/node-repo` and its peer dependencies.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/quorvane": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
