# Testing hooks

`handleHook(hook)` is the program that `runHook` runs: it reads one input from `Stdio`, runs the hook and writes the answer. A unit test gives it a `Stdio` whose stdin holds the input and whose stdout is recorded, and provides `NodeServices` for the `FileSystem` and `Path` that it also requires. Do not test through `runHook`: it starts a Node.js runtime and exits the process. In a real test, import the hook from its module instead of defining it in the test.

```ts
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { defineHook, deny, handleHook } from "@r_masseater/agent-effect-plugins";
import { Array as Arr, Effect, Predicate, Ref, Sink, Stdio, Stream } from "effect";

const guard = defineHook({
  entry: "file:///plugin/hooks/guard.ts",
  on: { PreToolUse: { tools: ["Bash"] } },
  run: (input) =>
    Effect.succeed(input.tool_input.command.includes("--force") ? deny("No force pushes.") : {}),
});

const answerTo = (input: object) =>
  Effect.gen(function* answerTo() {
    const chunks = yield* Ref.make<readonly string[]>([]);
    const stdio = Stdio.make({
      args: Effect.succeed([]),
      stdin: Stream.make(new TextEncoder().encode(JSON.stringify(input))),
      stdout: () =>
        Sink.forEachArray((parts: readonly (string | Uint8Array)[]) =>
          Ref.update(chunks, Arr.appendAll(Arr.filter(parts, Predicate.isString))),
        ),
      stderr: () => Sink.drain,
    });
    yield* handleHook(guard).pipe(Effect.provideService(Stdio.Stdio, stdio));
    return Arr.join(yield* Ref.get(chunks), "");
  });

const bash = (command: string) => ({
  session_id: "s",
  transcript_path: "/t.jsonl",
  cwd: "/repo",
  hook_event_name: "PreToolUse",
  tool_name: "Bash",
  tool_input: { command },
  tool_use_id: "t",
});

layer(nodeServices)("guard", (it) => {
  it.effect("denies a force push and says nothing otherwise", () =>
    Effect.gen(function* denies() {
      const forced = yield* answerTo(bash("git push --force"));
      const plain = yield* answerTo(bash("git push"));

      expect(JSON.parse(forced)).toMatchObject({
        hookSpecificOutput: { permissionDecision: "deny" },
      });
      expect(plain).toBe("");
    }),
  );
});
```

- A hook that fails with `blockHook(reason)` makes `handleHook` fail with an error whose `_tag` is `"HookBlocked"` and whose `reason` is the text; assert it with `Effect.flip`.
- An input for a tool that the hook does not list fails with `ToolNotListed`.
- Antigravity inputs go through the same `answerTo`: pass `{ conversationId, cwd, hookEventName: "PreToolUse", toolCall: { id, name: "run_command", args: { CommandLine } } }` and expect `{ "decision": "deny", "reason": ... }`.
- A `UserPromptSubmit` hook under Antigravity remembers the last prompt in a file under `XDG_CACHE_HOME`. Point that variable at a temporary directory in the test, for example with `Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({ XDG_CACHE_HOME: directory }))`.
