# @r_masseater/agent-effect-plugins

Write agent plugin hooks with [Effect](https://effect.website) once, with typed input and answers, and run them in Claude Code and in [Antigravity](https://antigravity.google). The same definitions generate both agents' `plugin.json` and `hooks.json`, so the matchers never drift from the code.

It requires Node.js 26 or later and Effect 4.

```sh
vp add @r_masseater/agent-effect-plugins effect @effect/platform-node-shared @effect/sql-sqlite-node
vp add -D @anthropic-ai/claude-agent-sdk
```

The Agent SDK is an optional peer: the tool input types come from it, and a hook needs it only to type-check.

## Core Concepts

- **Hook definition**: one `defineHook` call that names the events and tools and holds the code.
- **Answer**: what `run` returns, such as `deny`, `allow`, `addContext` or nothing.
- **Two agents**: the same definition generates the files of Claude Code and of Antigravity and is translated at run time.

## Write a hook

```ts
// hooks/guard.ts
import { defineHook, deny, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

export const guard = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.succeed(input.tool_input.command.startsWith("rm -rf") ? deny("Not here.") : {}),
});

if (import.meta.main) runHook(guard, "my-plugin");
```

`on` takes any of the hook events. For the tool events (`PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest` and `PermissionDenied`), `tools` lists the tools and types `tool_input`; `matcher` takes a raw matcher instead. Leave `timeout` out so the agent's default applies; set it, on the hook or on one event, only for a hook that needs longer. `node` passes options to node, such as `--use-env-proxy`. `async: true` lets Claude Code run the hook in the background. `onFailure: "block"` stops the tool call or the prompt when the hook crashes, cannot start or runs out of time; without it, both agents go on as if the hook had said nothing.

`run` returns an Effect of the answer: `{}` to say nothing, `deny`, `allow` or `addContext`, or any answer the event accepts. To block, return `deny(reason)` on `PreToolUse` and `{ decision: "block", reason }` on the other events that can be blocked. `runHook` provides the Node.js platform and OTLP tracing; use `runHookWithServices` to add services, or run `handleHook(hook)` in your own program.

The same hook runs in Antigravity. `runHook` tells the agents apart by their input, gives the hook the Claude Code input it stands for, and turns the answer into Antigravity's:

| Claude Code      | Antigravity   | Answer in Antigravity                                                 |
| ---------------- | ------------- | --------------------------------------------------------------------- |
| SessionStart     | SessionStart  | `addContext` becomes an injected system message                       |
| UserPromptSubmit | PreInvocation | runs once per prompt; `addContext` is injected, a block ends the turn |
| PreToolUse       | PreToolUse    | `allow`, `deny` and `ask` become the decision                         |
| PostToolUse      | PostToolUse   | nothing                                                               |
| Stop             | Stop          | a block continues the turn unless it is already a continuation        |

Tool names follow: `Bash` is `run_command`, `Read`, `Glob` and `Grep` are `read_file`, `Write` is `write_file`, `Edit`, `MultiEdit` and `NotebookEdit` are `edit_file`, `WebSearch` and `WebFetch` are `search_web`, `AskUserQuestion` is `ask_question`, `Skill` is `lookup_skill`, and an MCP tool is `call_mcp_tool` or `mcp_<server>_<tool>`. Other events, and Claude Code's function hooks, stay in Claude Code only.

To type an MCP tool's input, augment `ToolInputs`:

```ts
declare module "@r_masseater/agent-effect-plugins" {
  interface ToolInputs {
    mcp__github__push_files: { owner: string; repo: string };
  }
}
```

## Ask another model about the conversation

A hook that has a smaller model judge the session, or a mod that compacts it, must send the conversation within that model's token limit. `fitHistory` shortens it only as far as needed. The entry also imports `@r_masseater/quinvaro`, an optional peer:

```sh
vp add @r_masseater/quinvaro
```

```ts
import { fitHistory } from "@r_masseater/agent-effect-plugins/history";

const { history, tokens } = yield * fitHistory(messages, { maxTokens: 25_000, recent: 6 });
```

`messages` holds the `role`, `text`, `toolUses` and `toolResults` of each message, oldest first. Every tool result becomes a note of its length. Tool inputs are cut first, then long texts, then old messages and old calls; the first message and the `recent` last ones come after all others. It fails with `HistoryTooLarge` when even that does not fit. To ask about single tool calls, `finishedCalls(messages, recent)` lists the calls under the ids that `history` uses, with `pinned` on those in the kept messages, and `estimateTokens(text)` tells how much room a question takes. The entry needs no Node.js, so a mod can bundle it.

## Describe the plugin

```ts
// plugin.ts, at the plugin root
import { definePlugin } from "@r_masseater/agent-effect-plugins";

import { guard } from "./hooks/guard.ts";

export const plugin = definePlugin({
  entry: import.meta.url,
  hooks: [guard],
  manifest: { license: "MIT" },
});
```

`pluginFiles(plugin, { name, description, version }, install)` returns the text of `.claude-plugin/plugin.json` and the hooks file for Claude Code, and of `.antigravity-plugin/plugin.json` and the root `hooks.json` for Antigravity. The fields come from the caller, usually the plugin's `package.json`, and `install` from `dependencyInstallAt(directory)` of `@r_masseater/agent-effect-plugins/dependency-install`, which reads the pnpm workspace around the plugin's directory for the settings and patches that the dependency installer applies. Pass `version` only for a package published on npm, whose installed copies Claude Code knows by that version; without it, plugin.json gets no `version`, so Claude Code takes each commit of a plugin installed from the repository as a new version. `agent-effect-plugins sync` and msch pass it unless the package is private. `modules` lists Claude Code's function hooks. A plugin that ships its hooks bundled, such as a command published to npm, sets `command` on the hook to the file under the plugin root and its arguments, like `["dist/main.mjs", "hook"]`, and runs `handleHook` there.

Write the files with the command, or let `@r_masseater/msch` write them and report them when they are stale:

```sh
vp exec agent-effect-plugins sync [directory...]
vp exec agent-effect-plugins check [directory...]
```

Both look for each `plugin.ts` next to a `package.json` under the directories. `check` fails when a file differs from what `plugin.ts` makes.

## Agent skills

The package ships two agent skills in `skills/`: `write-plugin-hooks` for the code of a hook, and `generate-plugin-files` for `plugin.ts` and the files generated from it. Add `permissions: { "@r_masseater/agent-effect-plugins": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## Published on

[npm](https://www.npmjs.com/package/@r_masseater/agent-effect-plugins). The source lives in [masseater/ecosystems](https://github.com/masseater/ecosystems/tree/main/libs/agent-effect-plugins).
