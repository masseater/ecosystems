# @r_masseater/cc-effect-hooks

Write Claude Code plugin hooks with [Effect](https://effect.website), with each event's input decoded and typed and each answer typed. The same definitions generate the plugin's `plugin.json` and `hooks.json`, so the matchers never drift from the code.

It requires Node.js 26 or later and Effect 4.

```sh
bun add @r_masseater/cc-effect-hooks effect @effect/platform-node
bun add -d @anthropic-ai/claude-agent-sdk
```

The Agent SDK is an optional peer: the tool input types come from it, and a hook needs it only to type-check.

## Write a hook

```ts
// hooks/guard.ts
import { defineHook, deny, runHook } from "@r_masseater/cc-effect-hooks";
import { Effect } from "effect";

export const guard = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  timeout: 10,
  run: (input) =>
    Effect.succeed(input.tool_input.command.startsWith("rm -rf") ? deny("Not here.") : {}),
});

if (import.meta.main) runHook(guard, "my-plugin");
```

`on` takes any of the hook events. For the tool events (`PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest` and `PermissionDenied`), `tools` lists the tools and types `tool_input`; `matcher` takes a raw matcher instead. An event can set its own `timeout`. `node` passes options to node, such as `--use-env-proxy`.

`run` returns an Effect of the answer: `{}` to say nothing, `deny`, `allow` or `addContext`, or any answer the event accepts. Fail with `blockHook(reason)` to block with exit code 2. `runHook` provides the Node.js platform and OTLP tracing; use `runHookWithServices` to add services.

To type an MCP tool's input, augment `ToolInputs`:

```ts
declare module "@r_masseater/cc-effect-hooks" {
  interface ToolInputs {
    mcp__github__push_files: { owner: string; repo: string };
  }
}
```

## Describe the plugin

```ts
// plugin.ts, at the plugin root
import { definePlugin } from "@r_masseater/cc-effect-hooks";

import { guard } from "./hooks/guard.ts";

export const plugin = definePlugin({
  entry: import.meta.url,
  hooks: [guard],
  manifest: { license: "MIT" },
});
```

`pluginFiles(plugin, { name, description })` returns the text of `.claude-plugin/plugin.json` and of the hooks file. The name and description come from the caller, usually the plugin's `package.json`. plugin.json gets no `version`, so Claude Code takes each commit as a new version. `@r_masseater/msch` writes both files and reports them when they are stale.

## Agent skills

The package ships the agent skill `write-plugin-hooks` in `skills/`. Add `permissions: { "@r_masseater/cc-effect-hooks": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links it into the skill directories of your agents.

## Published on

[npm](https://www.npmjs.com/package/@r_masseater/cc-effect-hooks). The source lives in [masseater/ecosystems](https://github.com/masseater/ecosystems/tree/main/libs/cc-effect-hooks).
