import { Effect, Schema } from "effect";

import { readHookInput, runHook, writeJson } from "#/shared/lib/env.ts";
import { HookPlatform } from "#/shared/lib/platform.ts";

import { DENY_REASON, inPrincipleSession, touchesPrinciple } from "./principle.ts";

const PreToolUseInput = Schema.Struct({
  tool_name: Schema.String,
  transcript_path: Schema.optional(Schema.String),
  tool_input: Schema.Struct({
    file_path: Schema.optional(Schema.String),
    notebook_path: Schema.optional(Schema.String),
    command: Schema.optional(Schema.String),
  }),
});

const PreToolUseOutput = Schema.Struct({
  hookSpecificOutput: Schema.Struct({
    hookEventName: Schema.Literal("PreToolUse"),
    permissionDecision: Schema.Literal("deny"),
    permissionDecisionReason: Schema.String,
  }),
});

runHook(
  Effect.gen(function* principleGuard() {
    const input = yield* readHookInput(PreToolUseInput);
    const call = {
      toolName: input.tool_name,
      filePath: input.tool_input.file_path ?? input.tool_input.notebook_path ?? "",
      command: input.tool_input.command ?? "",
    };
    if (!touchesPrinciple(call)) {
      return;
    }
    const platform = yield* HookPlatform;
    const transcript = yield* platform.readText(input.transcript_path ?? "");
    if (inPrincipleSession(transcript)) {
      return;
    }
    yield* writeJson(PreToolUseOutput, {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: DENY_REASON,
      },
    });
  }),
);
