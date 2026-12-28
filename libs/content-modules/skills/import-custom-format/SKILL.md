---
name: import-custom-format
description: Use when files in a project's own text format (a DSL, a config or data format with its own extension) must be imported from TypeScript as modules with exact types, through a Vite plugin at build and test time, a module hook in plain Node.js scripts and a TypeScript 7 content mapper in the editor and tsc; when rename and go to definition must lead from TypeScript back into the original file; or when parse errors must show up as TypeScript diagnostics in the source file. Covers defineFormat, runMapper and declarationText from @r_masseater/content-modules.
---

# import-custom-format

Write one `defineFormat` that says how to read a file. It answers with the code the import runs, the parts of the declaration, and the issues found. Vite, Node.js and TypeScript all use that one definition.

## Setup

```sh
vp add @r_masseater/content-modules @r_masseater/quinvaro effect @effect/platform-node-shared ts-content-mapper
```

The content mapper needs TypeScript 7.1 or later, run with `--runExternalCode`.

The example format is `.kv`: one `key=value` per line.

```ts
import { defineFormat } from "@r_masseater/content-modules";
import { Effect } from "effect";

interface Entry {
  readonly key: string;
  readonly value: string;
  readonly start: number;
}

const entriesOf = (content: string) => {
  const entries: Entry[] = [];
  const issues: { start: number; end: number; message: string }[] = [];
  let start = 0;
  for (const line of content.split("\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) {
      entries.push({ key: line.slice(0, equals), value: line.slice(equals + 1), start });
    } else if (line.length > 0) {
      issues.push({ start, end: start + line.length, message: "expected key=value" });
    }
    start += line.length + 1;
  }
  return { entries, issues };
};

export const kvFormat = defineFormat({
  name: "kv",
  extension: ".kv",
  unreadable: "declare const kv: Readonly<Record<string, string>>;\nexport default kv;\n",
  read: ({ content }) => {
    const { entries, issues } = entriesOf(content);
    if (issues.length > 0) {
      return Effect.succeed({ issues });
    }
    const values = Object.fromEntries(entries.map(({ key, value }) => [key, value]));
    return Effect.succeed({
      code: `export default ${JSON.stringify(values)};\n`,
      declaration: [
        "declare const kv: {\n",
        ...entries.flatMap(({ key, start }) => [
          "  readonly ",
          { name: key, start, end: start + key.length },
          ": string;\n",
        ]),
        "};\nexport default kv;\n",
      ],
    });
  },
});
```

## Core Patterns

### Describe the declaration

| Part                   | Use it for                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `"text"`               | TypeScript with no place in the source                                                                |
| `{ name, start, end }` | a name from the source, written as a string literal with its escapes, for rename and go to definition |
| `{ start, end }`       | source text that is already valid TypeScript, such as a number                                        |

`start` and `end` are ordinary JavaScript string indices into the content. A name that has no place in the source goes in as text, `JSON.stringify(name)`.

### Report what is wrong

- Return only `{ issues }` when the file cannot be read. The import fails with `path:line:column message`, and the editor shows each issue at its place and gives the import the types of `unreadable`.
- Return `issues` next to `code` and `declaration` when the file can be used but something is wrong, such as a file it names that does not exist. The editor and `tsc` show them, and the import still works.

### Read other files

`read` is an Effect that may use `FileSystem` and `Path`. Read or look for other files with that `FileSystem`. Vite then reloads the import when one of them changes, and when a file appears in or leaves a directory that `read` listed. In Node.js `read` runs in a worker: if it ends the process or throws outside its Effect, that import fails with the reason and the next import gets a new worker.

### Load the files in Vite and Vitest

Add `kvFormat.vite()` to `plugins` in `vite.config.ts`. It writes the declaration next to the source as `<name>.d.kv.ts`, which TypeScript finds for `import config from "./config.kv"` when `allowArbitraryExtensions` is on.

### Load the files in a Node.js script

```ts
import { kvFormat } from "./kv-format.ts";

kvFormat.register(import.meta.url);
```

Save this as `kv-register.ts` and run a script with `node --import ./kv-register.ts script.ts`.

### Show types and issues in the editor and tsc

```ts
import { runMapper } from "@r_masseater/content-modules/mapper";

import { kvFormat } from "./kv-format.ts";

runMapper(kvFormat);
```

Declare this file in the `package.json` of the package that owns the format as `"typescript": { "contentMapper": { "exec": ["node", "dist/mapper.js"], "compilerOptions": [], "dynamicConfig": false } }`, and list the package with `"extensions": [".kv"]` under `contentMappers` in the `tsconfig.json` of the project that imports the files.

### Show the declaration somewhere else

`declarationText({ content, declaration })` from `@r_masseater/content-modules/declaration` returns the TypeScript as a string. It also runs in a browser, for a playground.

## Common Mistakes

### HIGH: Quoting a name yourself

```ts
export const keyPart = (key: string, start: number) => [
  '"',
  { start, end: start + key.length },
  '"',
];
```

A key such as `say"hi` produces `"say"hi"`, which is not a string literal, so the declaration stops parsing. Write `{ name: key, start, end }`.

### MEDIUM: Writing the extension without the dot

`extension: "kv"` also matches `config.mykv`. Write `".kv"`.

### MEDIUM: Converting offsets to bytes yourself

Give string indices. The offsets that the editor needs are computed from them, so converting first shifts every place after a character outside ASCII.

## Completion

- `import values from "./sample.kv"` in a Vitest test returns the parsed object, and so does the same import in a script run with `node --import ./kv-register.ts`.
- `sample.d.kv.ts` appears next to the sample and `tsc` accepts it.
- A broken sample shows each issue at its place in the editor.

## 出典

- [defineFormat](../../src/define-format/define-format.ts) and [the check of this skill](../../src/define-format/import-custom-format.boundary.test.ts)
- [the parts of a declaration](../../src/write-declaration/parts.ts) and [their tests](../../src/write-declaration/parts.test.ts)
- [the task check](../../tests/skills/import-custom-format/task.md)
