---
name: import-custom-format
description: Use when files in a project's own text format (a DSL, a config or data format with its own extension) must be imported from TypeScript as modules, with types and editor support that point back into the original file, through a Vite plugin at build and test time, a module hook in plain Node.js scripts and a TypeScript 7 content mapper in the editor; when generated TypeScript must keep a mapping to the spans of the source; or when parse errors must show up as TypeScript diagnostics in the source file. Covers the segments of @r_masseater/node-repo/mapped-import, mappedOutput from mapped-import/mapper, contentImport from mapped-import/vite and registerContentImport from mapped-import/node.
---

# import-custom-format

Describe the TypeScript that stands for a source file as a list of segments, each either generated text or text mapped to a span of the source. The same description serves the editor and the build: `mappedOutput` hands it to a TypeScript 7 content mapper for the editor and `tsc`, `renderSegments` writes it as a declaration file, and `contentImport` loads the file in Vite and Vitest. `registerContentImport` loads the file with the same loader in a Node.js script started with `node --import`.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared ts-content-mapper
```

`mapped-import/mapper` needs `ts-content-mapper`, `mapped-import/vite` needs `@effect/platform-node-shared` and Vite (`vite-plus`), and `mapped-import/node` needs `@effect/platform-node-shared`. Content mappers need TypeScript 7.1 or later run with `--runExternalCode`.

The example format is `.kv`: one `key=value` per line.

```ts
import { nameLiteral, text } from "@r_masseater/node-repo/mapped-import";
import type { Segment } from "@r_masseater/node-repo/mapped-import";
import type { Issue, Mapped } from "@r_masseater/node-repo/mapped-import/mapper";
import { Option } from "effect";

interface Entry {
  readonly key: string;
  readonly value: string;
  readonly keyStart: number;
  readonly valueStart: number;
}

export const parseKv = (content: string): { entries: Entry[]; issues: Issue[] } => {
  const entries: Entry[] = [];
  const issues: Issue[] = [];
  let start = 0;
  for (const line of content.split("\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) {
      entries.push({
        key: line.slice(0, equals),
        value: line.slice(equals + 1),
        keyStart: start,
        valueStart: start + equals + 1,
      });
    } else if (line.length > 0) {
      issues.push({ start, end: start + line.length, message: "expected key=value" });
    }
    start += line.length + 1;
  }
  return { entries, issues };
};

const literal = (name: string, start: number): readonly Segment[] =>
  nameLiteral({ name, span: Option.some({ start, end: start + name.length }) });

export const kvMapped = (content: string): Mapped => {
  const { entries, issues } = parseKv(content);
  if (issues.length > 0) {
    return {
      status: "error",
      fallback: "declare const kv: Readonly<Record<string, string>>;\nexport default kv;\n",
      issues,
    };
  }
  const segments: Segment[] = [text("declare const kv: {\n")];
  for (const { key, value, keyStart, valueStart } of entries) {
    segments.push(
      text("  readonly "),
      ...literal(key, keyStart),
      text(": "),
      ...literal(value, valueStart),
      text(";\n"),
    );
  }
  segments.push(text("};\nexport default kv;\n"));
  return { status: "ok", segments };
};
```

## Core Patterns

### Build segments

| Segment                               | Use it for                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `text(value)`                         | generated TypeScript with no place in the source                                             |
| `{ kind: "verbatim", start, end }`    | source text that is already valid TypeScript, copied 1:1                                     |
| `{ kind: "alias", text, start, end }` | a generated name that is the same symbol as the source span, for rename and go-to-definition |
| `{ kind: "atom", text, start, end }`  | generated text mapped to a source span as one indivisible unit                               |

`start` and `end` are ordinary JavaScript string indices into the content; the mapper converts them to the editor's encoding. `nameLiteral({ name, span })` writes a string literal for a name taken from the source: the original characters between quotes when they need no escaping, an alias of the escaped literal when they do, and plain quoted text when `span` is `Option.none()`. `quoted(value)` escapes a string as a TypeScript literal. `renderSegments({ content, segments })` returns the TypeScript text.

### Report parse errors as diagnostics

Return `{ status: "error", fallback, issues }` when the file does not parse. `fallback` is the TypeScript the editor sees meanwhile, so give it the module's exports with loose types. Each issue's `start` and `end` become a diagnostic with code 1 at that span of the source.

### Serve the editor and tsc with a content mapper

```ts
import { mappedOutput } from "@r_masseater/node-repo/mapped-import/mapper";
import { runContentMapper } from "ts-content-mapper";

import { kvMapped } from "./kv-mapped.ts";

runContentMapper({
  diagnosticSource: "kv",
  transform: ({ fileName, content }, { positionEncoding }) =>
    mappedOutput({ request: { fileName, content, positionEncoding }, mapped: kvMapped(content) }),
});
```

Declare the process in the mapper package's `package.json` as `"typescript": { "contentMapper": { "exec": ["node", "dist/mapper.js"], "compilerOptions": [], "dynamicConfig": false } }`, and list the package with `"extensions": [".kv"]` under `contentMappers` in the consuming `tsconfig.json`.

### Load the files in Vite and Vitest with contentImport

```ts
import { renderSegments } from "@r_masseater/node-repo/mapped-import";
import { contentImport } from "@r_masseater/node-repo/mapped-import/vite";
import type { ContentImport } from "@r_masseater/node-repo/mapped-import/vite";
import { Effect, Option } from "effect";

import { kvMapped, parseKv } from "./kv-mapped.ts";

export const kvContent: ContentImport = {
  name: "kv",
  extension: ".kv",
  load: ({ content }) =>
    Effect.sync(() => {
      const mapped = kvMapped(content);
      const values = Object.fromEntries(
        parseKv(content).entries.map(({ key, value }) => [key, value]),
      );
      return {
        code: `export default ${JSON.stringify(values)};\n`,
        declaration:
          mapped.status === "ok"
            ? Option.some(renderSegments({ content, segments: mapped.segments }))
            : Option.none(),
        watchFiles: [],
      };
    }),
};

export const kv = () => contentImport(kvContent);
```

Save this as `kv-plugin.ts` and add `kv()` to `plugins` in `vite.config.ts`.

- `code` is the JavaScript that the import evaluates to.
- `declaration`, when present, is written next to the source as `<name>.d.kv.ts` (`config.kv` gets `config.d.kv.ts`), only when its text changed. TypeScript finds it for `import config from "./config.kv"` when `allowArbitraryExtensions` is on, so `tsc` without the content mapper still type-checks the import.
- `watchFiles` lists other files the load read, through the `read` function it receives, so that editing them reloads the import.
- The extension is matched case-insensitively at the end of the module id; write it with its leading dot.
- Vitest does not cache these files, so a test always sees the current content.

`load` returns an `Effect` that cannot fail: turn a parse failure into `Effect.die(new Error(message))` so that Vite shows it.

### Load the files in a Node.js script with registerContentImport

```ts
import { registerContentImport } from "@r_masseater/node-repo/mapped-import/node";

import { kvContent } from "./kv-plugin.ts";

export const content = kvContent;

registerContentImport(content, import.meta.url);
```

Save this as `kv-register.ts` and run a script with `node --import ./kv-register.ts script.ts`; `import values from "./sample.kv"` in the script then evaluates the `code` that `load` returns.

- The second argument is the URL of a module that exports the `ContentImport` as `content`. `load` runs in a worker thread that imports that module, so pass `import.meta.url` of the module that both exports `content` and calls `registerContentImport`.
- Only `file:` URLs ending in the extension are loaded; `read` reads files from disk, and `declaration` and `watchFiles` are ignored.
- A `load` that dies makes the import throw an `Error` that starts with the file's path.

## Common Mistakes

### HIGH: Quoting a verbatim span yourself

```ts
import { text } from "@r_masseater/node-repo/mapped-import";
import type { Segment } from "@r_masseater/node-repo/mapped-import";

export const keyLiteral = (start: number, end: number): readonly Segment[] => [
  text('"'),
  { kind: "verbatim", start, end },
  text('"'),
];
```

A key such as `say"hi` produces `"say"hi"`, which is not a string literal, so the declaration and the editor's view of the file stop parsing. Use `nameLiteral`, which falls back to an escaped alias.

### MEDIUM: Writing the extension without the dot

`extension: "kv"` also matches ids such as `config.mykv`, and `config.kv` gets its declaration at `config..dkv.ts`, where TypeScript does not look. Write `".kv"`.

### MEDIUM: Converting offsets to bytes yourself

Spans are string indices. `mappedOutput` converts them to UTF-8 or UTF-16 positions as TypeScript negotiated; converting first shifts every span after a non-ASCII character.

## Completion

- `renderSegments` of a sample file returns TypeScript that parses, and the declaration file appears next to the sample after the Vite plugin loads it.
- `mappedOutput` of a broken sample returns the fallback text and one diagnostic per issue at the right offset.
- `import values from "./sample.kv"` in a Vitest test returns the parsed object, and so does the same import in a script run with `node --import ./kv-register.ts`.

## 出典

- [the segments](../../src/segment/segment.ts) and [their tests](../../src/segment/segment.test.ts)
- [mappedOutput](../../src/map-content/output.ts) and [its tests](../../src/map-content/output.test.ts)
- [contentImport](../../src/import-content/plugin.ts) and [its tests](../../src/import-content/plugin.test.ts)
- [registerContentImport](../../src/register-content-import/hooks.ts) and [its tests](../../src/register-content-import/hooks.test.ts)
- [the task check](../../tests/skills/import-custom-format/task.md)
