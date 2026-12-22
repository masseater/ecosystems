# @r_masseater/vite-plus-adopt

Checks which dependencies the workspaces of a pnpm repository declare, as a [vpa](https://www.npmjs.com/package/@r_masseater/vpa) tool. It bans packages, requires exact versions, and reports a package that two workspaces declare with different specifiers, all from the `dependencyRules` key of `vite.config.ts`.

This is a personal project by masseater. It is unofficial and has no affiliation with [Vite+](https://viteplus.dev) or [VoidZero](https://voidzero.dev).

## Core Concepts

- **Rule**: an entry of `banned`, `allowed` or `exactDependencies`. Its key is the reason, which the finding prints.
- **Specifier**: what a manifest writes as the version, such as `catalog:` or `^4.1.0`. Every workspace gives a package the same one.

## Published to

- npm: [@r_masseater/vite-plus-adopt](https://www.npmjs.com/package/@r_masseater/vite-plus-adopt)

## Usage

Requires Node.js 26.13.1 or later and Vite+ 1.10 or later.

```sh
vp add -D @r_masseater/vpa @r_masseater/vite-plus-adopt
```

```ts
// vite.config.ts
import { dependencyRules } from "@r_masseater/vite-plus-adopt";
import { defineConfig } from "@r_masseater/vpa";

export default defineConfig({
  dependencyRules: {
    banned: { "Import tests from vite-plus/test": ["vitest", "@vitest/*"] },
  },
  run: {
    tasks: {
      dependencyRules: { ...dependencyRules().task, cache: false },
      verify: { command: [], dependsOn: ["dependencyRules"] },
    },
  },
});
```

```sh
vp install
vp run dependencyRules
```

The other tools that this package used to run are packages of their own: [vpa-commitlint](https://www.npmjs.com/package/@r_masseater/vpa-commitlint), [vpa-textlint](https://www.npmjs.com/package/@r_masseater/vpa-textlint), [vpa-fallow](https://www.npmjs.com/package/@r_masseater/vpa-fallow), [vpa-attw](https://www.npmjs.com/package/@r_masseater/vpa-attw), [vpa-git-hooks](https://www.npmjs.com/package/@r_masseater/vpa-git-hooks), [vpa-dependencies](https://www.npmjs.com/package/@r_masseater/vpa-dependencies), [vpa-skills](https://www.npmjs.com/package/@r_masseater/vpa-skills) and [h56m](https://www.npmjs.com/package/@r_masseater/h56m).

## Skills

- [restrict-dependencies](skills/restrict-dependencies/SKILL.md)

## License

MIT
