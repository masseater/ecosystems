# @r_masseater/pnpm-files

Reads and changes the files of npm and pnpm with Effect, through the readers that npm and pnpm publish. Your code never parses a `package.json`, a `pnpm-workspace.yaml` or a `pnpm-lock.yaml` itself, so it sees each file the way the tool does.

```sh
vp add @r_masseater/pnpm-files effect @npmcli/package-json
```

```ts
import { updatePackageJson } from "@r_masseater/pnpm-files/npm";

export const addTestScript = (directory: string) =>
  updatePackageJson(directory, ({ scripts }) => ({
    scripts: { ...scripts, test: "vp test run" },
  }));
```

## Core Concepts

- **Manifest**: a `package.json` that is already read. `@r_masseater/pnpm-files` answers questions about one, such as which files its `exports` point to and which packages it needs at run time.
- **Upstream reader**: the package that npm or pnpm ships for one of its files. Each is an optional peer dependency, needed only by the entry that calls it.

| Entry                          | What it does                                                                     | Install with it                                                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@r_masseater/pnpm-files`      | Reads the entries, commands and dependencies out of a manifest                   | nothing                                                                                                                                                 |
| `@r_masseater/pnpm-files/npm`  | Reads, changes and creates `package.json`                                        | `@npmcli/package-json`                                                                                                                                  |
| `@r_masseater/pnpm-files/pnpm` | Reads and changes `pnpm-workspace.yaml`, and reads the projects and the lockfile | `@pnpm/deps.path @pnpm/lockfile.fs @pnpm/workspace.projects-reader @pnpm/workspace.workspace-manifest-reader @pnpm/workspace.workspace-manifest-writer` |
| `@r_masseater/pnpm-files/node` | Finds the `package.json` of an installed package or above a directory            | nothing                                                                                                                                                 |

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/pnpm-files": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
