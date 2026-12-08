---
name: write-plugin-hooks
description: >
  Use when writing or changing a Claude Code or Antigravity plugin hook in TypeScript with Effect, or
  the plugin.json and hooks.json of such a plugin: defineHook with its events, tools and timeout, the
  typed answers, runHook under both agents, and definePlugin with pluginFiles and the sync command.
---

# write-plugin-hooks

A hook written against raw JSON repeats the event's input shape in each plugin and each agent, and a matcher in hooks.json drifts from what the code expects. `defineHook` names the events and tools once in Claude Code's terms, types the input from them, and both Claude Code's and Antigravity's files are generated from the same values.

## Setup

```sh
bun add @r_masseater/agent-effect-plugins effect @effect/platform-node
bun add -d @anthropic-ai/claude-agent-sdk
```

## A hook

```ts
/// <reference types="node" />
import { defineHook, deny, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

export const guard = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.succeed(input.tool_input.command.includes("--no-verify") ? deny("Run the hooks.") : {}),
});

if (import.meta.main) runHook(guard, "my-plugin");
```

- `on` maps each event to its trigger: `tools` for a list of tool names (it types `tool_input`), `matcher` for a raw matcher, and `timeout` for that event only.
- One module may run for several events; narrow the input with `input.hook_event_name`.
- Return `{}` to say nothing. `deny(reason)` and `allow(reason)` answer `PreToolUse`; `addContext(event, text)` adds text for Claude. Any other answer is a plain object of the event's answer type.
- Fail with `blockHook(reason)` to block with exit code 2.
- `runHookWithServices(hook, { serviceName, services })` adds a layer the hook needs.
- A hook bundled into a published command sets `command: ["dist/main.mjs", "hook"]`, the file under the plugin root and its arguments, and that command runs `handleHook(hook)`. `async: true` runs it in the background in Claude Code.
- The same module runs under Antigravity: `runHook` reads its input, runs the hook as the Claude Code event (UserPromptSubmit for PreInvocation, once per prompt) and writes Antigravity's answer. Only SessionStart, UserPromptSubmit, PreToolUse, PostToolUse and Stop reach Antigravity.

## The plugin

Export `const plugin = definePlugin({ entry: import.meta.url, hooks, manifest })` from `plugin.ts` at the plugin root. `pluginFiles(plugin, { name, description, version })` returns `.claude-plugin/plugin.json`, the hooks file, `.antigravity-plugin/plugin.json` and the root `hooks.json`; `modules` lists Claude Code's function hooks. Do not edit those files by hand; regenerate them with `agent-effect-plugins sync`, or let msch do it. plugin.json gets the package `version` only when the package is published on npm, that is, not private. A plugin whose hooks import npm packages sets `installDependencies: true`: `pluginFiles` then also writes `hooks/install-deps.sh`, which installs the `package.json` dependencies into `CLAUDE_PLUGIN_DATA` at SessionStart and links them as `node_modules`, and runs every hook through it, because claude.ai can rebuild the plugin during a session and drop the link.
