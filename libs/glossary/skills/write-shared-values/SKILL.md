---
name: write-shared-values
description: Use when TypeScript code or a vite.config.ts must write a file extension, a well-known file name such as package.json or SKILL.md, the Git ref HEAD or the name of test files, for example a Vitest test.include, or when hime5 reports owned-literal for such a value. Covers the constants of @r_masseater/glossary and building test globs from TEST_FILE_MARKER and SCRIPT_EXTENSIONS.
---

# write-shared-values

`@r_masseater/glossary` holds the string values whose meaning is the same wherever they appear. Code imports them instead of spelling them again, and hime5 reports `owned-literal` when one of them is written as a literal.

## Setup

```sh
vp add @r_masseater/glossary
```

## Core Patterns

### Write a file name or an extension

| Constant                   | Value                   |
| -------------------------- | ----------------------- |
| `MARKDOWN_EXTENSION`       | `".md"`                 |
| `JSON_EXTENSION`           | `".json"`               |
| `SCRIPT_EXTENSION.ts`      | `".ts"`                 |
| `SCRIPT_EXTENSION.mjs`     | `".mjs"`                |
| `DECLARATION_EXTENSION.ts` | `".d.ts"`               |
| `GIT_HEAD`                 | `"HEAD"`                |
| `SKILL_FILE`               | `"SKILL.md"`            |
| `AGENTS_FILE`              | `"AGENTS.md"`           |
| `CLAUDE_FILE`              | `"CLAUDE.md"`           |
| `PACKAGE_JSON_FILE`        | `"package.json"`        |
| `PNPM_WORKSPACE_FILE`      | `"pnpm-workspace.yaml"` |
| `TSCONFIG_FILE`            | `"tsconfig.json"`       |
| `VITE_CONFIG_FILE`         | `"vite.config.ts"`      |

`SCRIPT_EXTENSION` holds `ts`, `tsx`, `mts`, `cts`, `js`, `jsx`, `mjs` and `cjs`, and `DECLARATION_EXTENSION` holds `ts`, `mts` and `cts`. `SCRIPT_EXTENSIONS` and `DECLARATION_EXTENSIONS` list their values.

Build longer strings from them, such as `` `README${MARKDOWN_EXTENSION}` `` or `` `${directory}/${PACKAGE_JSON_FILE}` ``, and name the result by what it means to your code.

### Write the test files of a workspace

A test file ends with `TEST_FILE_MARKER` and one of `SCRIPT_EXTENSIONS`. Write `test.include` of a `vite.config.ts` from them instead of relying on Vitest's default:

```ts
import { SCRIPT_EXTENSIONS, TEST_FILE_MARKER } from "@r_masseater/glossary";
import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: SCRIPT_EXTENSIONS.map((extension) => `src/**/*${TEST_FILE_MARKER}${extension}`),
  },
});
```

## Common Mistakes

### Spelling a test glob by hand

Wrong:

```ts
const include = ["src/**/*.test.ts"];
```

Correct:

```ts
import { SCRIPT_EXTENSIONS, TEST_FILE_MARKER } from "@r_masseater/glossary";

const include = SCRIPT_EXTENSIONS.map((extension) => `src/**/*${TEST_FILE_MARKER}${extension}`);
```

The hand-written glob drops `.test.tsx` and the other extensions, so those tests never run.

### Adding a value whose meaning depends on its spec

`"default"`, `"main"` and `.git` mean different things to different specs, so they are not in the glossary. Name them in the code that reads them.
