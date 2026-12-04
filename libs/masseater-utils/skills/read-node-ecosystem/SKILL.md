---
name: read-node-ecosystem
description: >
  Use when TypeScript code must read or write a package.json, read pnpm-workspace.yaml,
  pnpm-lock.yaml or the projects of a pnpm workspace, or find an installed package, as Effect
  values: PackageJson, decodePackageJson, readPackageJson, updatePackageJson, readWorkspaceManifest,
  lockedGraph, findWorkspaceProjects and findPackageJson.
---

# read-node-ecosystem

`@r_masseater/masseater-utils/kestrion` runs the official readers of npm, pnpm and Node.js and returns Effect values. Use it instead of parsing these files yourself or writing a Schema for the few fields you need, so every reader agrees with the tool that owns the file.

## Setup

```sh
vp add @r_masseater/masseater-utils effect @npmcli/package-json
```

Add the `@pnpm/*` package of each pnpm function you call. The main entry and `./node` need nothing more.

## Read a package.json

```ts
import { decodePackageJson, readPackageJson } from "@r_masseater/masseater-utils/kestrion/npm";
import { Effect } from "effect";

const name = readPackageJson("libs/a").pipe(Effect.map((manifest) => manifest.name));
const fromText = decodePackageJson(text);
```

Every field of `PackageJson` is optional. Check a field before you use it. Use `readVersionedPackageJson` when `name` and `version` must exist.

## Write a package.json

```ts
import { updatePackageJson } from "@r_masseater/masseater-utils/kestrion/npm";

const added = updatePackageJson("libs/a", { optionalDependencies: { b: "1.0.0" } });
```

`updatePackageJson` keeps the file's indentation and line endings. Use `writePackageJson` only for a new file.

## Read the fields

```ts
import {
  binEntriesOf,
  exportEntriesOf,
  runtimeDependencyNames,
} from "@r_masseater/masseater-utils/kestrion";
```

`exportEntriesOf` and `binEntriesOf` return pairs of a subpath or command and its target. Do not walk `exports` or `bin` by hand.

## Read pnpm

```ts
import { lockedGraph, readWorkspaceManifest } from "@r_masseater/masseater-utils/kestrion/pnpm";
```

Each call fails with `PnpmUnreadable`. Handle it where a missing or broken file is acceptable, for example with `Effect.orElseSucceed`.

## Find an installed package

```ts
import { findPackageJson } from "@r_masseater/masseater-utils/kestrion/node";

const file = findPackageJson("effect", import.meta.url);
```

Pass `import.meta.url` of your own module, so the package resolves as your `import` would.

## Common mistakes

### Declaring a partial Schema for package.json

Wrong:

```ts
const Manifest = Schema.Struct({ name: Schema.optional(Schema.String) });
const manifest = Schema.decodeOption(Schema.fromJsonString(Manifest))(text);
```

Correct:

```ts
import { decodePackageJson } from "@r_masseater/masseater-utils/kestrion/npm";

const manifest = decodePackageJson(text);
```

### Calling an upstream reader directly

Wrong:

```ts
import { readWorkspaceManifest } from "@pnpm/workspace.workspace-manifest-reader";
```

Correct:

```ts
import { readWorkspaceManifest } from "@r_masseater/masseater-utils/kestrion/pnpm";
```

### Resolving package.json through exports

Wrong:

```ts
const file = fileURLToPath(import.meta.resolve("effect/package.json"));
```

Correct:

```ts
import { findPackageJson } from "@r_masseater/masseater-utils/kestrion/node";

const file = findPackageJson("effect", import.meta.url);
```

This skill describes [`src/app`](../../src/app), [`src/entities/package-json`](../../src/entities/package-json), [`src/features/find-node-package`](../../src/features/find-node-package), [`src/features/read-npm`](../../src/features/read-npm), [`src/features/read-pnpm`](../../src/features/read-pnpm) and [`README.md`](../../README.md).
