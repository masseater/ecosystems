---
name: read-hook-input
description: >
  Use when a Claude Code plugin hook or script must read JSON it did not write, such as a hook
  payload on stdin or a settings file: runHook, runHookWith, readHookInput, writeHookOutput and blockHook for a
  hook written with Effect, and parseJson and isRecord for plain code.
---

# read-hook-input

A hook payload comes from outside the hook, so its shape is not guaranteed. `parseJson` and `isRecord` read it without a cast and without a thrown error.

## Setup

```sh
bun add @r_masseater/masseater-utils
```

Commit the `bun.lock` that `bun add` writes. Claude Code installs the dependencies of a plugin from its `package.json` and a text `bun.lock` when it caches the plugin.

## Run a hook with Effect

```sh
bun add @r_masseater/masseater-utils effect @effect/platform-node
```

```ts
import {
  blockHook,
  readHookInput,
  runHook,
  writeHookOutput,
} from "@r_masseater/masseater-utils/plugin-kit";
import { Effect, Schema } from "effect";

const Input = Schema.Struct({ tool_input: Schema.Struct({ command: Schema.String }) });
const Output = Schema.Struct({ systemMessage: Schema.String });

runHook("my-plugin")(
  Effect.gen(function* guard() {
    const input = yield* readHookInput(Input);
    if (input.tool_input.command.startsWith("pnpm")) {
      return yield* blockHook("Use vp instead of pnpm.");
    }
    yield* writeHookOutput(Output)({ systemMessage: "checked" });
  }),
);
```

`readHookInput` decodes the JSON on stdin with the schema and keeps only the fields the schema names. `writeHookOutput` encodes the value and writes it to stdout. `blockHook` ends the hook with exit code 2 and writes the reason to stderr, which Claude Code shows to the model. `runHook` provides the Node services and sends traces under the given service name, like `runMain`. When the hook needs another service, such as `Digest` from `effect/crypto`, use `runHookWith({ serviceName, services })` instead of providing the layer inside the program, as `runMainWith` does for scripts. List `effect` and `@effect/platform-node` in the plugin's `dependencies`, because they are optional peers of this package and Claude Code installs only what the plugin lists.

## Read a payload

```ts
import { isRecord, parseJson } from "@r_masseater/masseater-utils/plugin-kit";

const parsed = parseJson(text);
if (parsed._tag === "Some" && isRecord(parsed.value)) {
  console.log(parsed.value["tool_name"]);
}
```

`parseJson` returns `{ _tag: "None" }` when the text is not JSON and never throws. `isRecord` is false for `null`, arrays and primitives, so check it before reading keys.

This skill describes [`src/app`](../../src/app), [`src/features/run-main/model/hook-io.ts`](../../src/features/run-main/model/hook-io.ts), [`src/features/run-main/model/run-hook.ts`](../../src/features/run-main/model/run-hook.ts), [`src/shared/lib/record.ts`](../../src/shared/lib/record.ts) and [`README.md`](../../README.md).
