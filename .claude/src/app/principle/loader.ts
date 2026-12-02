import { Array as Arr, Effect, Option, Schema, String as Str } from "effect";

import { projectRoot, readHookInput, runHook, writeJson } from "#/shared/lib/env.ts";
import { HookPlatform } from "#/shared/lib/platform.ts";

import { candidatesOf, instruction } from "./principle.ts";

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

runHook(
  Effect.gen(function* principleLoader() {
    const input = yield* readHookInput(PostToolUseInput);
    const filePath = input.tool_input.file_path ?? input.tool_input.notebook_path ?? "";
    const platform = yield* HookPlatform;
    const root = yield* projectRoot;
    const candidates = candidatesOf(
      root,
      platform.resolve(filePath),
      platform.join,
      platform.relative,
    );
    const found = yield* Effect.findFirst(candidates, (candidate) => platform.exists(candidate));
    if (Option.isNone(found)) {
      return;
    }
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
