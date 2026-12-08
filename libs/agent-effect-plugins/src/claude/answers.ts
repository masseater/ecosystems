import type { HookEvent } from "./events.ts";
import type { HookOutput } from "./outputs.ts";

/** Claude Code hook events whose answer can carry additional context for the model. */
export type ContextEvent = Extract<
  HookEvent,
  | "PreToolUse"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "PostToolBatch"
  | "Notification"
  | "UserPromptSubmit"
  | "UserPromptExpansion"
  | "SessionStart"
  | "Setup"
  | "Stop"
  | "SubagentStart"
  | "SubagentStop"
  | "PostModelSwitch"
>;

/** Hook answer that adds text to the model's context for one of those events. */
export type ContextAnswer<Event extends ContextEvent> = Readonly<{
  hookSpecificOutput: Readonly<{ hookEventName: Event; additionalContext: string }>;
}>;

/** Answers a tool call before it runs by approving it, with the reason shown to Claude. */
export const allow = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    permissionDecisionReason: reason,
  },
});

/** Answers a tool call before it runs by refusing it, with the reason shown to Claude. */
export const deny = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  },
});

/** Builds the answer that hands extra text to the model for an event that accepts context. */
export const addContext = <Event extends ContextEvent>(
  event: Event,
  text: string,
): ContextAnswer<Event> => ({
  hookSpecificOutput: { hookEventName: event, additionalContext: text },
});
