---
name: edit-package-manifests
description: Use when TypeScript code with Effect must read or change a package.json (add a script, a dependency or a field, read the exports or the dependency names), read or update pnpm-workspace.yaml, read pnpm-lock.yaml or its dependency graph, list the projects of a pnpm workspace, or find where an installed package lives or which package.json is nearest above a directory, through the readers that npm and pnpm ship instead of parsing the files. Covers @r_masseater/pnpm-files and its npm, pnpm and node entries.
---

# edit-package-manifests

`@r_masseater/pnpm-files` wraps the readers and writers that npm and pnpm publish (`@npmcli/package-json`, `@pnpm/*`) as Effects. It reads the files the way the tools themselves do, so never parse these files with `JSON.parse` or a YAML parser.

## Setup

Each entry needs its upstream packages, which are optional peer dependencies:

| Entry                          | Install                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@r_masseater/pnpm-files`      | nothing besides `effect`                                                                                                                                |
| `@r_masseater/pnpm-files/npm`  | `@npmcli/package-json`                                                                                                                                  |
| `@r_masseater/pnpm-files/pnpm` | `@pnpm/deps.path @pnpm/lockfile.fs @pnpm/workspace.projects-reader @pnpm/workspace.workspace-manifest-reader @pnpm/workspace.workspace-manifest-writer` |
| `@r_masseater/pnpm-files/node` | nothing besides `effect`                                                                                                                                |

```sh
vp add @r_masseater/pnpm-files effect @npmcli/package-json
```

```ts
import { updatePackageJson } from "@r_masseater/pnpm-files/npm";

export const addScript = (directory: string, name: string, command: string) =>
  updatePackageJson(directory, ({ scripts }) => ({ scripts: { ...scripts, [name]: command } }));
```

`addScript("libs/app", "test", "vp test run")` adds the script, keeps the other scripts and every other field, and keeps the file's indentation and key order.

## Core Patterns

### Pick the reader by what you need from package.json

Each takes the directory that holds `package.json` and fails with the `PackageJsonUnreadable` tag (`path`, `reason`) for `Effect.catchTag` when the file is missing or a field has the wrong type. Two forms that published packages use are read as npm and Node.js read them: `keywords` in one text is split at its commas, and a `main` that is not a text is left out.

- `readPackageJson(directory)` returns `PackageJson`: only the fields the schema knows (`name`, `version`, `private`, `description`, `keywords`, `homepage`, `repository`, `files`, `main`, `types`, `bin`, `exports`, `imports`, `sideEffects`, `publishConfig`, `scripts`, `engines`, the four dependency sections, `peerDependenciesMeta`, `pnpm`, `overrides`, `resolutions` and a few more). Every other field, such as `type`, `packageManager` or `workspaces`, is left out.
- `readVersionedPackageJson(directory)` also requires `name` and `version`.
- `readRawPackageJson(directory)` returns every field as JSON.
- `decodePackageJson(text)` and `decodeVersionedPackageJson(text)` decode text you already hold, such as the output of `git show`, and return an `Option`.

### Change package.json with updatePackageJson

`updatePackageJson(directory, fields)` sets each given top-level field to the given value and leaves every other field, the indentation and the trailing newline as they were. A field you pass is replaced as a whole, so to add to a nested object such as `scripts` or `dependencies`, pass a function from the current `PackageJson` to the fields, as `addScript` does. Updates in one process run one after another, and the function gets what the update before it wrote, so updates that run at the same time keep each other's changes; between a separate `readPackageJson` and the update, another update can slip in and be lost. Two processes that change the same file at the same moment are not kept apart. `writePackageJson(directory, fields)` creates the file with exactly the given fields; use it only for a new package.

### Read dependency names and entries

```ts
import {
  optionalPeerNames,
  publicEntriesOf,
  runtimeDependencyNames,
} from "@r_masseater/pnpm-files";
import { readPackageJson } from "@r_masseater/pnpm-files/npm";
import { Effect } from "effect";

export const summary = Effect.fn(function* summary(directory: string) {
  const manifest = yield* readPackageJson(directory);
  return {
    runtime: runtimeDependencyNames(manifest),
    optionalPeers: optionalPeerNames(manifest),
    specifiers: publicEntriesOf(manifest).map(({ specifier }) => specifier),
  };
});
```

- `publicEntriesOf(manifest)` returns one item per subpath of `exports`, whatever form the field takes: `subpath` (`"./npm"`), `specifier` (`"@r_masseater/pnpm-files/npm"`) and `targets`, each with the `file` relative to the package, the `conditions` that lead to it from the outermost in (`["import", "types"]`) and the innermost `condition` alone (`"default"` without conditions). A package without `exports` has one item for `main` and `types`, with a leading `./` removed from their paths. Patterns with `*`, subpaths set to `null` and `./package.json` are left out.
- `binEntriesOf(manifest)` reads both forms of `bin` as `[command, file]` pairs.
- `runtimeDependencyNames` lists `dependencies`, `peerDependencies` and `optionalDependencies` once each, and `namesIn(manifest, sections)` lists the sections you name.
- `unscopedNameOf("@scope/tool")` is `"tool"`, and `repositoryUrl` drops the `git+` and `.git` that npm adds to a repository URL.

### Read and update the pnpm workspace

```ts
import {
  findWorkspaceProjects,
  readWorkspaceManifest,
  updateWorkspaceManifest,
} from "@r_masseater/pnpm-files/pnpm";
import { Effect, Option } from "effect";

export const projectNames = Effect.fn(function* projectNames(root: string) {
  const manifest = yield* readWorkspaceManifest(root);
  const patterns = Option.match(manifest, {
    onNone: () => [],
    onSome: ({ packages }) => packages ?? [],
  });
  const projects = yield* findWorkspaceProjects(root, patterns);
  return projects.map((project) => project.manifest.name);
});

export const pinAlpha = (root: string) =>
  updateWorkspaceManifest(root, { overrides: { alpha: "1.0.0" } });
```

- `readWorkspaceManifest(root)` returns `Option.none()` when there is no `pnpm-workspace.yaml`.
- `updateWorkspaceManifest(root, fields)` replaces each given top-level key and also takes a function from the current manifest, like `updatePackageJson`. To keep the other `overrides`, pass `({ overrides }) => ({ overrides: { ...overrides, alpha: "1.0.0" } })`.
- `findWorkspaceProjects(root, patterns)` returns pnpm's projects for the given `packages` patterns, each with `rootDir` and `manifest`.
- All of them fail with the `PnpmUnreadable` tag (`root`, `reason`) for `Effect.catchTag`.

### Read the lockfile

`readWantedLockfile(root)` returns `Option.none()` without `pnpm-lock.yaml`. `lockedPackageIds(root)` lists the keys of `packages`, and `lockedGraph(root)` returns one node per importer (`package.json` for the root, `<dir>/package.json` for the others) and per package, each with the dependency paths it resolves to; `link:` dependencies are left out.

### Find an installed package

`findPackageJson(specifier, base)` from `@r_masseater/pnpm-files/node` returns `Option.some(path)` of the `package.json` that Node would load for `specifier` from `base` (a file URL such as `import.meta.url`, or a path), and `Option.none()` when it is not installed. `installedPackageJson(name, directory)` does the same for a package installed in or above a directory given as a path, and `packageJsonAbove(directory)` returns the nearest `package.json` in that directory or one of its parents, or `Option.none()` when there is none up to the file system root.

## Common Mistakes

### Critical: Writing back what readPackageJson returned

```ts
import { readPackageJson, writePackageJson } from "@r_masseater/pnpm-files/npm";
import { Effect } from "effect";

export const addScript = Effect.fn(function* addScript(directory: string) {
  const manifest = yield* readPackageJson(directory);
  const fields = {
    ...manifest,
    scripts: { ...manifest.scripts, test: "vp test" },
  } as Parameters<typeof writePackageJson>[1];
  yield* writePackageJson(directory, fields);
});
```

`readPackageJson` drops the fields it does not know, so this deletes `"type": "module"` and every other unknown field from the file. The cast that this code needs to compile is the warning sign. Change files with `updatePackageJson`, passing only the fields you change.

### HIGH: Passing only the new entry of a nested field

`updatePackageJson(directory, { scripts: { test: "vp test" } })` replaces the whole `scripts` object and deletes the other scripts. Pass a function and spread the current value in, as `addScript` above does.

### HIGH: Parsing the files yourself

`JSON.parse` of `package.json` or a YAML parse of `pnpm-workspace.yaml` skips what npm and pnpm do when they read them, and the msch lint preset reports it. Use the readers above.

## Completion

- After a change, read the file again with `readRawPackageJson` and compare it with the expected object: every field you did not mean to change is still there.
- If a reader fails with the `PackageJsonUnreadable` or `PnpmUnreadable` tag, its `reason` holds the upstream error; a missing optional peer shows up as a failed import of `@npmcli/package-json` or `@pnpm/...` instead.

## 出典

- [the npm readers and writers](../../src/read-npm/package-json.ts) and [their tests](../../src/read-npm/package-json.test.ts)
- [the package.json schema](../../src/package-json/package-json.ts), [the dependency helpers](../../src/package-json/dependencies.ts), [the entry reader](../../src/package-json/entries.ts) and [the name helpers](../../src/package-json/names.ts)
- [the workspace manifest](../../src/read-pnpm/workspace-manifest.ts), [the projects](../../src/read-pnpm/projects.ts) and [the lockfile](../../src/read-pnpm/lockfile.ts)
- [findPackageJson](../../src/find-package/find.ts)
- [the rules of pnpm-files](../../AGENTS.md)
- [the task check](evals/new-script/prompt.md)
