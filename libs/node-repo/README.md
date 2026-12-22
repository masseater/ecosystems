# @r_masseater/node-repo

Effect building blocks for Node.js tools and repository automation, one library per subpath. Every package a subpath needs besides `effect` is an optional peer dependency, and it requires Node.js 26 or later.

```sh
vp add @r_masseater/node-repo effect
```

| Subpath                                  | What it does                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `@r_masseater/node-repo/node-main`       | Runs an Effect program as a Node.js entry point.                           |
| `@r_masseater/node-repo/plugin-kit`      | Shared code for Claude Code plugin hooks and scripts.                      |
| `@r_masseater/node-repo/model-server`    | Local models that every Claude Code plugin hook shares, in one process.    |
| `@r_masseater/node-repo/github-workflow` | Helpers for GitHub Actions steps written with Effect.                      |
| `@r_masseater/node-repo/mapped-import`   | Imports files in your own format from TypeScript.                          |
| `@r_masseater/node-repo/kestrion`        | The Node.js package ecosystem as Effect.                                   |
| `@r_masseater/node-repo/effect2rs`       | Serde Rust types generated from Effect Schema.                             |
| `@r_masseater/node-repo/effect2cs`       | C# types generated from Effect Schema.                                     |
| `@r_masseater/node-repo/process`         | Runs commands and reads their output with Effect.                          |
| `@r_masseater/node-repo/local-server`    | Address and token discovery for apps that talk to a server on the same PC. |
| `@r_masseater/node-repo/usage-meter`     | Counts which exports of a library its callers call.                        |
| `@r_masseater/node-repo/shell-commands`  | The commands a shell command line runs, read from its syntax tree.         |

```ts
import { runMain } from "@r_masseater/node-repo/node-main";
import { Console } from "effect";

runMain("my-tool")(Console.log("hello"));
```

## Core Concepts

- **Subpath**: each library is imported on its own, and only its optional peers need installing.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/node-repo": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
