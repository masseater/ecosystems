---
name: write-plugin-hooks
description: Use when writing or changing the code of a Claude Code or Antigravity plugin hook in TypeScript with Effect and @r_masseater/agent-effect-plugins, such as a guard that denies or allows a tool call, a hook that adds context at session start or on each prompt, a Stop hook that keeps the agent working, a hook that needs files, HTTP or its own services, typed input for an MCP tool, a hook or mod that sends the conversation to a model with a small context, a unit test of a hook, or one hook body that must behave the same under Antigravity. For listing hooks in plugin.json and hooks.json and keeping those files in sync, use generate-plugin-files.
---

# write-plugin-hooks

A hook is one module under the plugin root that exports the value of `defineHook` and starts it only when Node runs the file. Write it in this order: pick the events and tools, return an answer, block by answering, give it services, then check it by piping a sample input into the file.

## 出典

- [README](../../README.md)
- [defineHook and its types](../../src/claude/define-hook.ts)
- [answers](../../src/claude/answers.ts) and [the answer schema](../../src/claude/outputs.ts)
- [tool input types](../../src/claude/tools.ts)
- [runHook and handleHook](../../src/define-hook/run-hook.ts) and [their tests](../../src/define-hook/run-hook.test.ts)
- [the Antigravity translation](../../src/define-hook/antigravity.ts) and [its tool names](../../src/antigravity/tools.ts)

## Setup

The package needs Node.js 26.13.1 or later and Effect 4. The Agent SDK only supplies the tool input types, so it is an optional peer and a dev dependency:

```sh
pnpm add @r_masseater/agent-effect-plugins effect @effect/platform-node-shared @effect/sql-sqlite-node
pnpm add -D @anthropic-ai/claude-agent-sdk
```

`hooks/guard.ts`, under the plugin root:

```ts
import { defineHook, deny, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

const FORCE_PUSH = /\bgit\s+push\b.*\s(?:--force|-f)(?:\s|$)/u;

export const guard = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.succeed(
      FORCE_PUSH.test(input.tool_input.command)
        ? deny("Force pushes rewrite shared history. Push without --force.")
        : {},
    ),
});

if (import.meta.main) {
  runHook(guard, "guard-plugin");
}
```

- `entry: import.meta.url` tells the plugin generator which file to start; the file must sit inside the plugin directory.
- The hook value must be exported, because `plugin.ts` imports it to write `hooks.json`.
- `if (import.meta.main)` keeps `runHook` from reading stdin when `plugin.ts` imports the file. Never call `runHook` at the top level.
- The second argument of `runHook` is the service name used in error lines and OTLP traces.
- Node runs the `.ts` file as is, by stripping types, so use only erasable TypeScript: no `enum`, `namespace` or constructor parameter properties.

Check it before registering it. The first command must print a `deny` answer, the second nothing:

```sh
echo '{"session_id":"s","transcript_path":"/t.jsonl","cwd":"/","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push --force"},"tool_use_id":"t"}' | node hooks/guard.ts
echo '{"session_id":"s","transcript_path":"/t.jsonl","cwd":"/","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git push"},"tool_use_id":"t"}' | node hooks/guard.ts
```

## Core Patterns

### Choose the events and the tools

`on` maps each hook event to its trigger. One hook may take several events; its input is then the union of their inputs, so narrow on `hook_event_name` before reading event fields.

For the tool events, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest` and `PermissionDenied`, give `tools`: it narrows `tool_name` and types `tool_input` from the Agent SDK. `matcher` takes Claude Code's matcher text instead and leaves `tool_input` as an untyped record: text of only letters, digits, `_`, `-`, spaces, `,` and `|` is a list of exact names, and any other text is an unanchored regular expression, so every tool of an MCP server is `mcp__<server>__.*`, not `mcp__<server>`; use it only for patterns that `tools` cannot list. The two are exclusive. Leave `timeout` out so the agent's default applies (600 seconds for most Claude Code events); a trigger's `timeout` overrides the hook's for that event, for a hook that needs longer.

```ts
import { addContext, defineHook, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

export const notes = defineHook({
  entry: import.meta.url,
  on: { SessionStart: {}, PostToolUse: { tools: ["Write", "Edit"] } },
  run: (input) =>
    Effect.succeed(
      input.hook_event_name === "SessionStart"
        ? addContext("SessionStart", `Session started by ${input.source}.`)
        : addContext("PostToolUse", `Changed ${input.tool_input.file_path}; run the tests.`),
    ),
});

if (import.meta.main) {
  runHook(notes, "notes-plugin");
}
```

### Answer

`run` returns an Effect of the answer. Its type allows only the fields of the hook's own events.

- `{}` says nothing; `runHook` writes no output at all.
- `deny(reason)` and `allow(reason)` decide a `PreToolUse` call. For "ask the user", return `{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason } }`.
- `addContext(event, text)` adds text to the conversation for the events that accept `additionalContext`; pass the event the input came from.
- Any other field of Claude Code's hook answer can be returned as an object, such as `{ decision: "block", reason }` on `Stop` or `updatedInput` on `PreToolUse`.

### Block

A block is an answer: `deny(reason)` on `PreToolUse`, `{ decision: "block", reason }` on `Stop`, `UserPromptSubmit`, `PostToolUse` and the other events that accept `decision`. Claude Code shows the reason to the agent. A failure of the Effect, including a decoding error or a defect, exits with code 1 and blocks nothing, and neither does a hook that cannot start or runs out of time. When letting an unchecked call through is worse than stopping a harmless one, add `onFailure: "block"` to the hook: the tool call or prompt is then stopped with the error as the reason. Claude Code needs version 2.1.295 or later for it and ignores it on `Stop`, `SubagentStop`, `TaskCompleted`, `TeammateIdle` and `async` hooks. The guard then also stops every call it matches while its packages cannot be installed, so list only the tools it must see.

A `Stop` hook that keeps the agent working must let it stop once it is already continuing because of a stop hook, or it loops:

```ts
import { defineHook, runHook } from "@r_masseater/agent-effect-plugins";
import { Effect } from "effect";

export const keepGoing = defineHook({
  entry: import.meta.url,
  on: { Stop: {} },
  run: (input) =>
    Effect.succeed(
      input.stop_hook_active
        ? {}
        : { decision: "block" as const, reason: "Run the tests before you stop." },
    ),
});

if (import.meta.main) {
  runHook(keepGoing, "verify-plugin");
}
```

### Use services

`runHook` provides the Node.js services (`FileSystem`, `Path`, `ChildProcessSpawner` and the rest of `NodeServices`), an `HttpClient`, and OTLP tracing configured from the environment. A hook that needs anything else is started with `runHookWithServices` and a layer that may itself use those services:

```ts
import { defineHook, deny, runHookWithServices } from "@r_masseater/agent-effect-plugins";
import { Context, Effect, Layer } from "effect";

class Protected extends Context.Service<Protected, { readonly branches: readonly string[] }>()(
  "guard-plugin/Protected",
) {}

export const branches = defineHook({
  entry: import.meta.url,
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.gen(function* run() {
      const { branches: names } = yield* Protected;
      const hit = names.find((name) => input.tool_input.command.includes(`push origin ${name}`));
      return hit === undefined ? {} : deny(`Open a pull request instead of pushing to ${hit}.`);
    }),
});

if (import.meta.main) {
  runHookWithServices(branches, {
    serviceName: "guard-plugin",
    services: Layer.succeed(Protected, Protected.of({ branches: ["main"] })),
  });
}
```

### Type an MCP tool

`tools` accepts any `mcp__<server>__<tool>` name, typed as an untyped record. To type one, augment `ToolInputs` once in the plugin:

```ts
declare module "@r_masseater/agent-effect-plugins" {
  interface ToolInputs {
    mcp__github__push_files: { owner: string; repo: string; branch: string };
  }
}
```

### Send the conversation to another model

A hook that has another model judge the session shortens the conversation to that model's limit with `fitHistory`. It replaces every tool result with a note of its length and shortens the rest only as far as `maxTokens` needs, the first message and the `recent` last ones after all others. This entry also needs the optional peer `@r_masseater/quinvaro`:

```ts
import { fitHistory } from "@r_masseater/agent-effect-plugins/history";
import { Effect } from "effect";

export const stateOf = (messages: Parameters<typeof fitHistory>[0]) =>
  fitHistory(messages, { maxTokens: 25_000, recent: 6 }).pipe(
    Effect.map(({ history }) => ({ goal: "Is the task finished?", history })),
  );
```

Count the text around `history` with `estimateTokens` and take it off `maxTokens`. To ask about single tool calls, name them by the `id` that `finishedCalls(messages, recent)` gives them, which is the one `history` shows. `HistoryTooLarge` means that not even the shortest form fits. Source: [the stages](../../src/history/stages.ts).

### Run under Antigravity

The same file runs in Antigravity without changes: `runHook` recognizes Antigravity's input, gives `run` the Claude Code input it stands for, and translates the answer back. Only `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse` and `Stop` exist there. Before relying on a hook in Antigravity, read [the Antigravity translation](references/antigravity.md).

## Common Mistakes

### HIGH: Starting the hook at the top level

```ts
runHook(guard, "guard-plugin");
```

`agent-effect-plugins sync`, `check` and msch import `plugin.ts`, which imports every hook. A top-level `runHook` then reads stdin: in a terminal the command hangs, with closed stdin it fails with `guard-plugin: Expected a valid JSON string`. Wrap the call in `if (import.meta.main)`. Source: [runHook reads stdin](../../src/define-hook/run-hook.ts), [sync imports plugin.ts](../../src/sync-plugin/sync.ts).

### HIGH: Changing `tools` without regenerating hooks.json

`hooks.json` holds the matcher Claude Code filters with. When it still lists a tool that `tools` no longer lists, every call of that tool fails with `ToolNotListed (event: PreToolUse, tool: Write)` and exit code 1; when it lacks a newly listed tool, the hook never runs for it. Regenerate the files after each change to `on`, as <skill:@r_masseater/agent-effect-plugins#generate-plugin-files> describes. Source: [ToolNotListed](../../src/define-hook/run-hook.ts).

### HIGH: Using `matcher` to read tool fields

`on: { PreToolUse: { matcher: "^Bash$" } }` types `tool_input` as `Readonly<Record<string, unknown>>`, so `input.tool_input.command` does not compile. List the tools with `tools: ["Bash"]`. Source: [Trigger and InputOf](../../src/claude/define-hook.ts).

### MEDIUM: Throwing or dying to block

A thrown error or `Effect.die` exits with code 1, which Claude Code reports as a hook error and does not block. Return `deny(reason)` on `PreToolUse`, or `{ decision: "block", reason }` on the other events. Source: [the answer schema](../../src/claude/outputs.ts).

### MEDIUM: Expecting every Claude Code tool name in Antigravity

Antigravity has no counterpart of `Glob`, `Grep`, `NotebookEdit` or `WebFetch`, so a hook that lists only those never runs there, and Antigravity searches files through `Bash`. Read [the Antigravity translation](references/antigravity.md) for the full mapping and the fields that `tool_input` carries.

## Completion

- Piping a sample input into `node hooks/<file>.ts` prints the expected answer, or nothing for a silent answer, and exits with code 0.
- `node -e 'await import("./hooks/<file>.ts")' < /dev/null` prints nothing and exits with code 0. If it prints an error, `runHook` is not behind `if (import.meta.main)`.
- When the hook needs a unit test, read [testing hooks](references/testing.md).
- Register the hook and regenerate the plugin files with <skill:@r_masseater/agent-effect-plugins#generate-plugin-files>.
