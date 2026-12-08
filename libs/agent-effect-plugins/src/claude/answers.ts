import type { HookEvent } from "./events.ts";
import type { HookOutput } from "./outputs.ts";

/** @hime5 agent-effect-plugins.answers.context-event */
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

export type ContextAnswer<Event extends ContextEvent> = Readonly<{
  hookSpecificOutput: Readonly<{ hookEventName: Event; additionalContext: string }>;
}>;

export const allow = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    permissionDecisionReason: reason,
  },
});

export const deny = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  },
});

export const addContext = <Event extends ContextEvent>(
  event: Event,
  text: string,
): ContextAnswer<Event> => ({
  hookSpecificOutput: { hookEventName: event, additionalContext: text },
});
