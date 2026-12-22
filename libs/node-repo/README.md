# @r_masseater/node-repo

The parts of a Node.js command that are not its own work, for tools written with [Effect](https://effect.website).

```ts
#!/usr/bin/env node
import { start } from "@r_masseater/node-repo/command";

import manifest from "../package.json" with { type: "json" };

start(manifest, import("../src/cli.ts"));
```

`start` runs an `effect/cli` command with the Node.js services, one-line failures, the right exit code and traces. Write the command, and leave the rest here.

```sh
vp add @r_masseater/node-repo @r_masseater/quinvaro effect @effect/platform-node-shared @effect/sql-sqlite-node string-width
```

It requires Node.js 26 or later and Effect 4.

| Import                               | What you no longer write                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `@r_masseater/node-repo/command`     | Starting a command with its services, failure lines, exit code and traces        |
| `@r_masseater/node-repo/findings`    | Printing what a check found with its source lines, and failing when it found any |
| `@r_masseater/node-repo/process`     | Running another program, or leaving a script running after the command has ended |
| `@r_masseater/node-repo/local-state` | Keeping downloads, answers and claims on the user's machine between runs         |
| `@r_masseater/node-repo/actions`     | Handing values to later steps of a GitHub Actions job                            |
| `@r_masseater/node-repo/usage`       | Counting which exports of a library its callers use                              |

## Core Concepts

- **Command**: an `effect/cli` command. The entry file only starts it, and the command decides the exit code by succeeding or failing.
- **Finding**: something a check found, as a rule, a place and a message. `reportFindings` turns findings into output, annotations and the exit code.
- **Local state**: what a tool keeps for its next run, named by its owner and a name. Where it lies and how runs share it stay hidden.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/node-repo": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
