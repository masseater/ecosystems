---
name: restrict-dependencies
description: Use when a pnpm workspace repository on Vite+ must ban a package in its manifests, allow it in only some workspaces, require exact versions, or keep every workspace on one specifier of a package, with the dependencyRules key of vite.config.ts and the vpa-dependency-rules command of @r_masseater/vite-plus-adopt. Also use when a run reports a banned, exact-dependencies, same-specifier or peer-ranges finding.
---

# restrict-dependencies

`vpa-dependency-rules` reads the `dependencies`, `devDependencies`, `peerDependencies` and `optionalDependencies` of every `package.json` in the pnpm workspace (the root and the `packages` globs of `pnpm-workspace.yaml`) and checks them against the `dependencyRules` key of the root `vite.config.ts`. Each finding names the manifest it comes from.

## Setup

1. Install the tool.

   ```sh
   vp add -D @r_masseater/vpa @r_masseater/vite-plus-adopt
   ```

2. Add the rules and the task. Write the reason of each rule as its key, because the finding prints it.

   ```ts
   import { dependencyRules } from "@r_masseater/vite-plus-adopt";
   import { defineConfig } from "@r_masseater/vpa";

   export default defineConfig({
     dependencyRules: {
       banned: {
         "Import tests from vite-plus/test": ["vitest", "@vitest/*"],
       },
       allowed: {
         "The legacy suite still runs on vitest": {
           workspaces: ["libs/legacy"],
           dependencies: ["vitest"],
           fields: ["devDependencies"],
         },
       },
       exactDependencies: {
         "The CLI ships its dependencies as they were tested": ["apps/cli"],
       },
     },
     run: {
       tasks: {
         dependencyRules: { ...dependencyRules().task, cache: false },
         verify: { command: [], dependsOn: ["dependencyRules"] },
       },
     },
   });
   ```

3. Run `vp run dependencyRules`.

## Core Patterns

### How each rule decides

- `banned` maps a reason to package-name globs. Every matching declaration fails as `banned`, in any field.
- `allowed` maps a reason to exceptions to `banned`. A declaration is exempt only when its manifest is in one of `workspaces` (globs of workspace folders, `.` for the root), its name matches one of `dependencies`, and its field is in `fields`.
- `exactDependencies` maps a reason to workspace globs whose `dependencies` must be exact versions such as `2.1.1`. A range, a `catalog:` or a tag fails as `exact-dependencies`. Other fields are not checked.

### Findings without a rule

These run on every run, even with `dependencyRules: {}`:

- `same-specifier`: two manifests declare the same package outside `peerDependencies` with different specifiers. `workspace:` specifiers and the `dependencies` of `exactDependencies` workspaces are left out. Use one specifier everywhere, such as `catalog:`.
- `peer-ranges`: two `peerDependencies` ranges of the same package do not intersect, so no single version satisfies every workspace.

## Common Mistakes

- **Leaving out `fields` in an exception.** Without it the exception covers every field, including the `dependencies` that ship to users.
- **Running from a workspace directory.** The key is read from the root `vite.config.ts`.

## Completion

- `vp run dependencyRules` passes.
- Declare a banned package in one workspace on purpose, see the `banned` finding with your reason, then revert it.

## 出典

- [settings.ts](../../src/settings.ts)
- [dependency-rules.ts](../../src/dependency-rules.ts)
