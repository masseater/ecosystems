# @r_masseater/kestrion

Reads and changes the files of npm and pnpm with Effect, through the readers that npm and pnpm publish. Your code never parses a `package.json`, a `pnpm-workspace.yaml` or a `pnpm-lock.yaml` itself, so it sees each file the way the tool does.

```sh
vp add @r_masseater/kestrion effect @npmcli/package-json
```

```ts
import { readPackageJson, updatePackageJson } from "@r_masseater/kestrion/npm";
import { Effect } from "effect";

export const addTestScript = Effect.fn(function* addTestScript(directory: string) {
  const { scripts } = yield* readPackageJson(directory);
  yield* updatePackageJson(directory, { scripts: { ...scripts, test: "vp test run" } });
});
```

## Core Concepts

- **Manifest**: a `package.json` that is already read. `@r_masseater/kestrion` answers questions about one, such as which files its `exports` point to and which packages it needs at run time.
- **Upstream reader**: the package that npm or pnpm ships for one of its files. Each is an optional peer dependency, needed only by the entry that calls it.

| Entry                        | What it does                                                                     | Install with it                                                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@r_masseater/kestrion`      | Reads the entries, commands and dependencies out of a manifest                   | nothing                                                                                                                                                 |
| `@r_masseater/kestrion/npm`  | Reads, changes and creates `package.json`                                        | `@npmcli/package-json`                                                                                                                                  |
| `@r_masseater/kestrion/pnpm` | Reads and changes `pnpm-workspace.yaml`, and reads the projects and the lockfile | `@pnpm/deps.path @pnpm/lockfile.fs @pnpm/workspace.projects-reader @pnpm/workspace.workspace-manifest-reader @pnpm/workspace.workspace-manifest-writer` |
| `@r_masseater/kestrion/node` | Finds the `package.json` of an installed package or above a directory            | nothing                                                                                                                                                 |

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/kestrion": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
