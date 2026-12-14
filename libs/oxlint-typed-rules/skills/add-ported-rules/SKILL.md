---
name: add-ported-rules
description: Use when a TypeScript project that lints with oxlint or `vp lint` of Vite+ needs the rules of @tanstack/eslint-plugin-start, @tanstack/eslint-plugin-query, @tanstack/eslint-plugin-router, eslint-plugin-drizzle, @remotion/eslint-plugin or @eslint-react/eslint-plugin, including the rules that need type information, without installing ESLint or typescript-eslint. Covers registering the entry points of @r_masseater/oxlint-typed-rules as jsPlugins, the rule ids they get, spreading their configs into `rules`, the options a rule needs to avoid false reports, and the rules that never report here. Writing a new type-aware rule is a separate task.
---

# add-ported-rules

`@r_masseater/oxlint-typed-rules` turns each upstream ESLint plugin into an oxlint JS plugin.
oxlint does not give JS plugins type information, so the package builds a TypeScript 7 program with `tsrs` for each linted file and hands the rules the `parserServices` they read.
Every entry point is registered in `jsPlugins`, and every rule id starts with the plugin's `meta.name`:

| Entry point                                       | Rule prefix       | Configs                                                                                                  |
| ------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| `@r_masseater/oxlint-typed-rules/tanstack-start`  | `tanstack-start`  | none; enable `no-client-code-in-server-component` and `no-async-client-component` by name                |
| `@r_masseater/oxlint-typed-rules/tanstack-query`  | `tanstack-query`  | `recommended`, `recommendedStrict`, `flat/recommended`, `flat/recommended-strict`                        |
| `@r_masseater/oxlint-typed-rules/tanstack-router` | `tanstack-router` | `recommended`, `react-recommended`, `react-recommended-type-checked` and their `flat/` forms             |
| `@r_masseater/oxlint-typed-rules/drizzle`         | `drizzle`         | `recommended`, `all`                                                                                     |
| `@r_masseater/oxlint-typed-rules/remotion`        | `@remotion`       | `recommended`                                                                                            |
| `@r_masseater/oxlint-typed-rules/react`           | `@eslint-react`   | the upstream configs, such as `recommended-type-checked`, `strict-typescript` and `disable-type-checked` |

## Setup

Install the package as a dev dependency. `tsrs` (the TypeScript 7 compiler) and `effect` are its peer dependencies; add them too when the package manager does not install peers.

```sh
npm install -D @r_masseater/oxlint-typed-rules tsrs effect
```

Put the plugins and their rules in the `lint` block of `vite.config.ts`. oxlint without Vite+ reads the same `jsPlugins` and `rules` from `.oxlintrc.json`, where a config is written out rule by rule.

```ts
import tanstackQuery from "@r_masseater/oxlint-typed-rules/tanstack-query";
import { defineConfig } from "vite-plus";

const drizzleObjectName = ["db"];

export default defineConfig({
  lint: {
    jsPlugins: [
      "@r_masseater/oxlint-typed-rules/tanstack-start",
      "@r_masseater/oxlint-typed-rules/tanstack-query",
      "@r_masseater/oxlint-typed-rules/drizzle",
    ],
    rules: {
      "tanstack-start/no-client-code-in-server-component": "error",
      "tanstack-start/no-async-client-component": "error",
      ...tanstackQuery.configs["flat/recommended"].rules,
      "drizzle/enforce-delete-with-where": ["error", { drizzleObjectName }],
      "drizzle/enforce-update-with-where": ["error", { drizzleObjectName }],
    },
  },
});
```

Result: `vp lint` (or `oxlint`) reports, for example, `tanstack-start(no-client-code-in-server-component)` on `renderServerComponent(<StatefulWidget />)` when `StatefulWidget` calls `useState` in another file.

## Core Patterns

### Let the rules find the type information

Nothing is configured for types. For each linted file the package asks `tsrs` for the project that owns it, the `tsconfig.json` that includes the file, and `tsrs` falls back to a project of its own when none does. Imports between files resolve through that project, which is how `no-client-code-in-server-component` follows `renderServerComponent(<Widget />)` into the file that defines `Widget`.
When the text oxlint lints differs from the file on disk, that text replaces the file in the program, so unsaved editor buffers are checked as typed.

### Spread a config, then override single rules

The configs of `tanstack-query`, `tanstack-router`, `drizzle` and `@remotion` are `{ rules }` objects whose keys already carry the prefix from the table, and whose values are only `"error"`, `"warn"` or `"off"`.
Spread one, then write the rules whose severity or options differ after it:

```ts
import remotion from "@r_masseater/oxlint-typed-rules/remotion";
import tanstackRouter from "@r_masseater/oxlint-typed-rules/tanstack-router";
import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    jsPlugins: [
      "@r_masseater/oxlint-typed-rules/tanstack-router",
      "@r_masseater/oxlint-typed-rules/remotion",
    ],
    rules: {
      ...tanstackRouter.configs["flat/react-recommended"].rules,
      ...remotion.configs.recommended.rules,
      "tanstack-router/create-route-property-order": "error",
    },
  },
});
```

### Take the React configs through a severity filter

The configs of the `react` entry point are typed `Readonly<Record<string, unknown>> | undefined`, so spreading one into `defineConfig({ lint: { rules } })` fails type checking with `Type 'unknown' is not assignable`. Their values are always `"error"`, `"warn"` or `"off"`; keep them with a type guard:

```ts
import eslintReact from "@r_masseater/oxlint-typed-rules/react";
import { defineConfig } from "vite-plus";

type Severity = "error" | "warn" | "off";

const isSeverity = (entry: [string, unknown]): entry is [string, Severity] =>
  entry[1] === "error" || entry[1] === "warn" || entry[1] === "off";

const severities = (rules: Readonly<Record<string, unknown>> = {}): Record<string, Severity> =>
  Object.fromEntries(Object.entries(rules).filter(isSeverity));

export default defineConfig({
  lint: {
    jsPlugins: ["@r_masseater/oxlint-typed-rules/react"],
    rules: severities(eslintReact.configs["recommended-type-checked"].rules),
  },
});
```

### Share the plugins from a preset package

When the lint config lives in a preset package that the linted project does not depend on directly, give oxlint absolute paths, because a bare specifier is resolved from the linted project:

```ts
import { fileURLToPath } from "node:url";

const resolved = (specifier: string): string => fileURLToPath(import.meta.resolve(specifier));

export const jsPlugins = [
  { name: "tanstack-start", specifier: resolved("@r_masseater/oxlint-typed-rules/tanstack-start") },
  { name: "@eslint-react", specifier: resolved("@r_masseater/oxlint-typed-rules/react") },
];
```

Keep `name` equal to the prefix in the table.

## Common Mistakes

### HIGH: Spreading the drizzle config without `drizzleObjectName`

```ts
import drizzle from "@r_masseater/oxlint-typed-rules/drizzle";

export const rules = { ...drizzle.configs.recommended.rules };
```

Without `drizzleObjectName`, `enforce-delete-with-where` and `enforce-update-with-where` report every `.delete(...)` and `.update(...)` call, so `sessions.delete(id)` on a `Map` is reported as a Drizzle delete without `where`. The configs carry only severities, so the option has to be written on the rule, as in Setup, with the names your code gives the Drizzle database.

### HIGH: Renaming a plugin in `jsPlugins`

```json
{
  "jsPlugins": [{ "name": "start", "specifier": "@r_masseater/oxlint-typed-rules/tanstack-start" }]
}
```

The object form renames the prefix, so `tanstack-start/no-client-code-in-server-component` stops matching and oxlint refuses the whole config with `Plugin 'tanstack-start' not found`. The config keys of the package are written with the names in the table, so use the string form, or an object whose `name` is that prefix.

### MEDIUM: Expecting `tanstack-router/prefer-structural-sharing` to report

The rule exists, and `react-recommended-type-checked` enables it, but the `tanstack-router` entry point passes no type information to its rules ([tanstack-router.ts](../../src/tanstack-router.ts) uses `plainRules`), and the upstream rule returns no visitor without a program. It never reports here; the `upstream` field of [package.json](../../package.json) records why it was not ported. Use `react-recommended` and set `structuralSharing` by review.

### MEDIUM: Loading a ported rule that oxlint already runs natively

This package is for the rules oxlint lacks. When oxlint has a rule of the same name built in, or runs it through tsgolint (the `typescript/` rules such as `no-floating-promises`), enable that one instead. With tsgolint enabled as well, type information is built twice, once by this package through `tsrs` and once by tsgolint, and memory grows by that much ([README](../../README.md), Performance).

## Completion

1. Run `vp lint` (or `oxlint`) on a file that breaks one enabled rule of each plugin. The output names each rule as `<prefix>(<rule>)`, such as `drizzle(enforce-delete-with-where)`. A `Plugin '<prefix>' not found` error means a rule key and a `jsPlugins` name disagree.
2. Run it on code that must stay clean, such as `Map#delete` next to `db.delete`. A report there means a rule is missing its options.
3. oxlint stops with `Rule '<rule>' not found in plugin '<prefix>'` when a rule key is misspelled; fix the key from the plugin's `rules` object. A rule that loads but never reports on a case it should flag is `tanstack-router/prefer-structural-sharing`; drop it.

## 出典

- [README](../../README.md)
- [package.json](../../package.json)
- [tanstack-start.ts](../../src/tanstack-start.ts), [tanstack-query.ts](../../src/tanstack-query.ts), [tanstack-router.ts](../../src/tanstack-router.ts), [drizzle.ts](../../src/drizzle.ts), [remotion.ts](../../src/remotion.ts), [react.ts](../../src/react.ts)
- [upstream-plugin.ts](../../src/upstream-plugin/upstream-plugin.ts)
- [program.ts](../../src/program.ts)
- [typed-rule.ts](../../src/typed-rule/typed-rule.ts)
- [upstream-plugin.test.ts](../../src/upstream-plugin.test.ts)
