---
name: write-hook-scripts
description: Use when writing a Claude Code plugin hook or plugin script in TypeScript with Effect, for example a PreToolUse guard that refuses a Bash command, a hook that answers Claude Code with JSON, or a hook that reads the JSON payload Claude Code sends on stdin, and when such a hook must keep downloaded or built files between runs in the user's cache folder. Covers runHook, runHookWith, readHookInput, writeHookOutput, blockHook, cacheRootEffect and isRecord from @r_masseater/node-repo/plugin-kit.
---

# write-hook-scripts

A hook is a Node.js entry point that reads one JSON payload on stdin and answers with its exit code, stderr or JSON on stdout. `plugin-kit` reads and writes that protocol with Effect Schema and runs the hook with `runHook`, which knows that exit code 2 needs its reason on stderr.

## 前提

- <skill:@r_masseater/node-repo#run-effect-main>: `runHook` and `runHookWith` are `runMain` and `runMainWith` with the hook reporting added, so the services, the failure report and the tracing described there apply unchanged.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared
```

```ts
import { blockHook, readHookInput, runHook } from "@r_masseater/node-repo/plugin-kit";
import { Effect, Schema } from "effect";

const PreToolUse = Schema.Struct({
  tool_name: Schema.String,
  tool_input: Schema.Struct({ command: Schema.optional(Schema.String) }),
});

const guard = Effect.gen(function* guardBash() {
  const input = yield* readHookInput(PreToolUse);
  const command = input.tool_input.command ?? "";
  if (command.startsWith("npm ")) {
    return yield* blockHook("Use vp instead of npm.");
  }
});

runHook("guard")(guard);
```

Register the file as a `command` hook, for example `node ${CLAUDE_PLUGIN_ROOT}/hooks/guard.ts` under `PreToolUse` with the matcher `Bash`. For `npm install` it exits with 2 and writes `Use vp instead of npm.` to stderr, which Claude Code shows to the model. For any other command it exits with 0 and prints nothing.

## Core Patterns

### Read the payload with a schema of only the fields you use

`readHookInput(schema)` decodes stdin with `Schema.fromJsonString(schema)`. A `Schema.Struct` ignores the fields it does not name, so list only what the hook reads; the payload of each event carries more. Text that is not JSON, or JSON of the wrong shape, fails with a `SchemaError`, which `runHook` reports as `<name>: <message>` with exit code 1, a non-blocking error in Claude Code.

### Block with blockHook

`blockHook(reason)` fails with `HookBlocked`. Under `runHook` the reason goes to stderr followed by a newline and the process exits with 2. Do not print the reason yourself as well.

### Answer with JSON on stdout

```ts
import { readHookInput, runHook, writeHookOutput } from "@r_masseater/node-repo/plugin-kit";
import { Effect, Schema } from "effect";

const SessionStart = Schema.Struct({ cwd: Schema.String });

const Answer = Schema.Struct({
  hookSpecificOutput: Schema.Struct({
    hookEventName: Schema.Literal("SessionStart"),
    additionalContext: Schema.String,
  }),
});

const context = Effect.gen(function* addContext() {
  const { cwd } = yield* readHookInput(SessionStart);
  yield* writeHookOutput(Answer)({
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `Working in ${cwd}.` },
  });
});

runHook("context")(context);
```

`writeHookOutput(schema)(value)` encodes the value with the schema and writes the JSON text to stdout without a trailing newline. Write it once, and print nothing else to stdout.

### Provide services to a hook

`runHookWith({ serviceName, services })` takes a layer the same way `runMainWith` does.

### Keep files in the user's cache folder

```ts
import { cacheRootEffect } from "@r_masseater/node-repo/plugin-kit";
import { Effect, FileSystem } from "effect";

export const modelDirectory = Effect.gen(function* modelDirectory() {
  const directory = yield* cacheRootEffect(["my-plugin", "models"]);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(directory, { recursive: true });
  return directory;
});
```

`cacheRootEffect(segments)` joins the segments below `XDG_CACHE_HOME`, or below `$HOME/.cache` (then `%USERPROFILE%/.cache`) when it is unset or empty, and fails with `CacheRootError` when none of them is set. It only builds the path; create the directory yourself. The same function is exported from `@r_masseater/node-repo/cache`.

### Narrow unknown JSON without a schema

`isRecord(value)` is true for a plain object with string keys. Use it for a value whose shape the hook does not own, such as a field of a settings file it passes through.

## Common Mistakes

### HIGH: Running a hook with runMain

```ts
import { runMain } from "@r_masseater/node-repo/node-main";
import { blockHook } from "@r_masseater/node-repo/plugin-kit";

runMain("guard")(blockHook("Use vp instead of npm."));
```

The process still exits with 2, but `HookBlocked` is marked as already reported, so `runMain` prints nothing and Claude Code receives an empty reason. Run hooks with `runHook` or `runHookWith`.

### HIGH: Writing debug output to stdout in a hook that answers with JSON

`Console.log` writes to stdout, so Claude Code can no longer parse the answer. Write diagnostics with `Console.error`.

## Completion

- Pipe a sample payload into the hook: `echo '{"tool_name":"Bash","tool_input":{"command":"npm install"}}' | node guard.ts; echo $?` prints the reason on stderr and `2`.
- Pipe a payload it should allow: exit code 0 and no output, or exactly one JSON value on stdout for an answering hook.
- Pipe `not json`: one line `<name>: ...` on stderr and exit code 1.

## 出典

- [runHook](../../src/run-main/run-hook.ts) and [the hook input and output](../../src/run-main/hook-io.ts), with [their tests](../../src/run-main/hook-io.test.ts)
- [cacheRootEffect](../../src/cache.ts) and [its tests](../../src/cache.test.ts)
- [the plugin-kit entry](../../src/plugin-kit.ts)
- [the task check](../../tests/skills/write-hook-scripts/task.md)
