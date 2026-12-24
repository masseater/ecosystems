---
name: generate-plugin-files
description: Use when registering hooks written with @r_masseater/agent-effect-plugins in a Claude Code or Antigravity plugin, which means writing the plugin's plugin.ts and generating .claude-plugin/plugin.json, hooks/hooks.json, .antigravity-plugin/plugin.json and the root hooks.json from it; also when those files are stale or fail in CI, when choosing whether plugin.json carries a version, when hooks cannot find effect or other packages after the plugin is installed from a Git marketplace, or when a CLI published to npm must start its own hooks. For the code inside a hook, use write-plugin-hooks.
---

# generate-plugin-files

`plugin.ts` at the plugin root lists the plugin's hooks; `agent-effect-plugins sync` writes both agents' manifests and hooks files from it, and `agent-effect-plugins check` fails when a written file differs. Write `plugin.ts`, decide how the installed plugin gets its dependencies, run `sync`, then make `check` part of the repository's checks. Never edit the generated files by hand.

## 前提

- <skill:@r_masseater/agent-effect-plugins#write-plugin-hooks>, for the hook modules that `plugin.ts` imports.
- Sources: [README](../../README.md), [definePlugin and pluginFiles](../../src/define-plugin/plugin.ts) and [their tests](../../src/define-plugin/plugin.test.ts), [the Claude Code files](../../src/define-plugin/claude-files.ts), [the Antigravity files](../../src/define-plugin/antigravity-files.ts), [the hook commands](../../src/define-plugin/hook-commands.ts), [the dependency installer](../../src/define-plugin/install-deps.ts) and [the workspace settings it carries](../../src/sync-plugin/dependency-install.ts), [sync and check](../../src/sync-plugin/sync.ts), [the command](../../src/cli.ts) and [the manifest schema](../../src/define-plugin/manifest.ts).

## Setup

The plugin directory holds `package.json`, `plugin.ts` and the hook modules:

```text
guard-plugin/
  package.json
  plugin.ts
  hooks/guard.ts
```

`plugin.ts`:

```ts
import { definePlugin } from "@r_masseater/agent-effect-plugins";

import { guard } from "./hooks/guard.ts";

export const plugin = definePlugin({
  entry: import.meta.url,
  hooks: [guard],
  manifest: { license: "MIT" },
});
```

Then write the files and confirm they match:

```sh
vp exec agent-effect-plugins sync
vp exec agent-effect-plugins check
```

`sync` prints one `wrote <directory>/<file>` line per file it changed; `check` prints `stale <directory>/<file>` for each file that differs and exits with code 1. Both search every directory given (the current directory by default) for a `plugin.ts` next to a `package.json`, skipping `node_modules` and `.git`. In a repository that uses `@r_masseater/msch`, msch writes the files and reports stale ones itself.

## Core Patterns

### Know what is generated

| File                              | Written when                                                    | Holds                                                                                        |
| --------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `.claude-plugin/plugin.json`      | always                                                          | `name`, `description`, `version`, the `manifest` fields, and `hooks` when `hooksFile` is set |
| `hooks/hooks.json` or `hooksFile` | the plugin has hooks, `modules` or the installer                | one `node ${CLAUDE_PLUGIN_ROOT}/<module>` command per event, with the `tools` matcher        |
| `.antigravity-plugin/plugin.json` | always                                                          | `name`, `description`, `version`, `author`, `homepage`, `repository`, `license`, `keywords`  |
| `hooks.json`                      | a hook takes an event Antigravity has, or the installer is on   | one group per started file, keyed by its path without extension                              |
| `hooks/install-deps.sh`           | `installDependencies: true`                                     | the dependency installer                                                                     |
| `hooks/patches/<file>`            | `installDependencies: true` and the workspace patches a package | a patch file that the installer applies                                                      |

`tools: ["Bash"]` becomes the matcher `Bash` for Claude Code, a list of exact names, and `^(\x72un_command)$` for Antigravity, a regular expression escaped with `RegExp.escape`. A tool name with characters other than letters, digits, `_` and `-` makes the Claude Code matcher a regular expression too. `node` on a hook adds Node.js flags before the file, `timeout` is copied to each command and also sets `--process-timeout` to nine tenths of it, so Node stops the hook before the agent does, and `async` to each Claude Code command. `manifest` also takes `author`, `homepage`, `repository`, `keywords`, `types`, `userConfig` and `mcpServers`; `modules` lists Claude Code's function hooks.

### Name and version the plugin

`sync` takes the plugin's `name` from `package.json` without its scope (`@acme/guard-plugin` becomes `guard-plugin`), and its `description` too. It writes `version` only when `package.json` has a version and is not `"private": true`.

- A plugin published to npm keeps a version: Claude Code knows its installed copies by it.
- A plugin installed from its Git repository through a marketplace sets `"private": true`: plugin.json then has no version, and Claude Code takes each commit as a new version. With a version, Claude Code keeps the installed copy until someone raises the version.

### Give installed hooks their dependencies

Claude Code and Antigravity run each hook with `node` from the installed plugin directory. A plugin installed from Git has no `node_modules`, so a hook that imports `effect` or this package fails with `ERR_MODULE_NOT_FOUND` and exit code 1, which blocks nothing unless the hook has `onFailure: "block"`: a guard silently stops guarding. Set `installDependencies: true`:

```ts
import { definePlugin } from "@r_masseater/agent-effect-plugins";

import { guard } from "./hooks/guard.ts";

export const plugin = definePlugin({
  entry: import.meta.url,
  hooks: [guard],
  installDependencies: true,
  manifest: { license: "MIT" },
});
```

Every hook then starts through `sh ${CLAUDE_PLUGIN_ROOT}/hooks/install-deps.sh <module>`. The script installs the `dependencies` of `package.json` with `pnpm install --prod` into `packages/<checksum>` of the plugin data directory (`CLAUDE_PLUGIN_DATA` or `PLUGIN_DATA`), where the checksum covers `package.json`, the script and the patches, links them as the plugin's `node_modules`, and runs the hook with `NODE_USE_ENV_PROXY=1` and `NODE_COMPILE_CACHE` in the data directory. When no hook takes `SessionStart`, `sync` adds a `SessionStart` command that only installs; otherwise the plugin's `SessionStart` hooks install first. A `timeout` on `SessionStart` is raised to at least 120 seconds, because the first installation needs the time; Claude Code gets no `timeout` when the hook sets none, and Antigravity, whose default is 30, always gets 120. On the other events `--within` takes the place of `--process-timeout`: the script starts Node.js with what the installation left of it.

- Put every package a hook imports at run time in `dependencies`, including `@r_masseater/agent-effect-plugins`, `effect`, `@effect/platform-node-shared` and `@effect/sql-sqlite-node`; `devDependencies` are not installed.
- When the plugin sits in a pnpm workspace, `sync` and msch copy the workspace's `registry`, `allowBuilds` and `patchedDependencies` into the script and its patch files into `hooks/patches/`, so the installed copy uses the repository's registry, build approvals and patched packages. A patch for a package that the plugin does not install is ignored.
- A hook with `onFailure: "block"` gets `--must-run`: where the points below say that hooks are skipped with exit code 0, it exits with code 1, and the agent stops what it guards.
- The script needs `pnpm` on `PATH` and access to the registry. When the installation fails, the hooks are skipped with exit code 0 and the installation is tried again 5 minutes later, and the script prints why, with the end of `install.log` in the plugin data directory. Claude Code adds that text to the conversation on `SessionStart` and `UserPromptSubmit`. Under Antigravity it goes to stderr only.
- A hook that must run where packages cannot be installed is bundled instead: set `command` as in [Start hooks from a bundled command](#start-hooks-from-a-bundled-command). `installDependencies: true` then still installs the packages on `SessionStart` for the plugin's other code.
- Two versions of the plugin that share the data directory, such as in a session that was open during an update, each keep their own packages. Sets that were installed more than 14 days ago are removed after a new installation, and a hook that needs one again installs it again.
- When the plugin already has a `node_modules` that the script did not link, the script only runs the hook.
- A script that a skill starts with `node` resolves the same `node_modules` once a `SessionStart` command has linked them, so a plugin whose code runs only from its skills sets `installDependencies: true` too.
- While another process is installing, a hook waits up to `HOOK_DEPS_WAIT_SECONDS` (8 by default) and is skipped with exit code 0 if the install has not finished. The next hook takes over from a process that was stopped while it installed. Without a plugin data directory the hook is skipped too. Both print why in the same way.

### Start hooks from a bundled command

A plugin shipped as a built command, such as a CLI published to npm, sets `command` on each hook to the file under the plugin root and its arguments. The generated command is `node ${CLAUDE_PLUGIN_ROOT}/dist/cli.mjs hook guard`, never through the installer:

```ts
import { defineHook, deny } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

export const guard = defineHook({
  entry: import.meta.url,
  command: ["dist/cli.mjs", "hook", "guard"],
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.succeed(input.tool_input.command.includes("--force") ? deny("No force pushes.") : {}),
});
```

The `hook guard` subcommand of the bundled CLI runs `handleHook(guard)`, which reads the input from stdin and writes the answer to stdout. `entry` must still point inside the plugin directory.

## Common Mistakes

### A plugin installed from Git without `installDependencies`

The hooks cannot resolve their imports in the installed copy, fail with exit code 1 on every call, and block nothing. Set `installDependencies: true` and list the runtime packages under `dependencies`. Source: [the hook commands](../../src/define-plugin/hook-commands.ts), [the installer](../../src/define-plugin/install-deps.ts).

### HIGH: A lockfile in the plugin directory

Claude Code installs the dependencies from a `bun.lock`, `npm-shrinkwrap.json` or `package-lock.json` in the plugin directory into every cached copy of the plugin, without the patches of `pnpm-workspace.yaml`, and keeps each old copy for 14 days. The script then finds `node_modules` and installs nothing. Commit no lockfile there; msch reports one. Source: [Claude Code's plugin dependencies](https://web.archive.org/web/20261211060451/https://code.claude.com/docs/en/plugins/loading.md).

### HIGH: Exporting the plugin under another name

```ts
export default definePlugin({ entry: import.meta.url, hooks: [guard] });
```

`sync` and `check` read the export named `plugin` and fail with `PluginUnloadable (... reason: SchemaError(Missing key at ["plugin"]))`. Write `export const plugin = definePlugin(...)`. Source: [moduleFiles](../../src/define-plugin/plugin.ts).

### HIGH: Editing a generated file

A hand edit of `hooks/hooks.json` or `plugin.json` makes `check` fail, and the next `sync` reverts it. Change `plugin.ts`, the hook's `on`, or `package.json`, then run `sync`. Source: [sync and check](../../src/sync-plugin/sync.ts).

### HIGH: Runtime packages in `devDependencies`

The installer runs `pnpm install --prod`, so a hook whose `effect` is a dev dependency still fails after installation. Source: [the installer](../../src/define-plugin/install-deps.ts).

### MEDIUM: A hook module that starts itself on import

`sync` imports `plugin.ts` and through it every hook. A hook that calls `runHook` outside `if (import.meta.main)` makes `sync` hang in a terminal, or fail with `Expected a valid JSON string`. Fix the hook as <skill:@r_masseater/agent-effect-plugins#write-plugin-hooks> describes.

### MEDIUM: A hook outside the plugin directory

A hook whose `entry` is not under the directory of `plugin.ts` fails `sync` with `HookOutsidePlugin`, because the generated commands are relative to the plugin root. Move the module into the plugin. Source: [moduleIn](../../src/define-plugin/hook-commands.ts).

## Completion

- `vp exec agent-effect-plugins check` prints nothing and exits with code 0.
- `.claude-plugin/plugin.json` carries the expected `name`, and a `version` only for a plugin published to npm.
- `hooks/hooks.json` lists each hook event with the matcher of its `tools`, and `hooks.json` lists the events Antigravity runs.
- Run the check in CI, or rely on msch where the repository uses it, so a changed hook without regenerated files fails before it ships.
