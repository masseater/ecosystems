import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";

import { projectRoot, readHookInput, runHook, writeJson } from "#/shared/lib/env.ts";
import { HookPlatform } from "#/shared/lib/platform.ts";

import { PRINCIPLE_FILE, directoriesAbove, instruction } from "./principle.ts";

const PostToolUseInput = Schema.Struct({
  transcript_path: Schema.optional(Schema.String),
  tool_input: Schema.Struct({
    file_path: Schema.optional(Schema.String),
    notebook_path: Schema.optional(Schema.String),
  }),
});

const PostToolUseOutput = Schema.Struct({
  hookSpecificOutput: Schema.Struct({
    hookEventName: Schema.Literal("PostToolUse"),
    additionalContext: Schema.String,
  }),
});

const nearestPrinciple = Effect.fn("nearestPrinciple")(function* nearestPrinciple(
  filePath: string,
) {
  const platform = yield* HookPlatform;
  const root = yield* projectRoot;
  const relativePath = platform.relative(root, platform.resolve(filePath));
  const candidates = pipe(
    directoriesAbove(relativePath),
    Arr.map((dir) => platform.join(root, ...dir, PRINCIPLE_FILE)),
  );
  return yield* Effect.findFirst(candidates, (candidate) => platform.exists(candidate));
});

runHook(
  Effect.gen(function* principleLoader() {
    const input = yield* readHookInput(PostToolUseInput);
    const found = yield* nearestPrinciple(
      input.tool_input.file_path ?? input.tool_input.notebook_path ?? "",
    );
    if (Option.isNone(found)) {
      return;
    }
    const platform = yield* HookPlatform;
    const transcript = yield* platform.readText(input.transcript_path ?? "");
    if (Str.includes(found.value)(transcript)) {
      return;
    }
    yield* writeJson(PostToolUseOutput, {
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: instruction(found.value),
      },
    });
  }),
);
