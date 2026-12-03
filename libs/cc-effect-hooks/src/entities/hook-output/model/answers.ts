import type { HookOutput } from "./outputs.ts";

/** An event whose answer can add text for Claude. */
export type ContextEvent =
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
  | "PostModelSwitch";

/** An answer that adds text for Claude after the event. */
export type ContextAnswer<Event extends ContextEvent> = Readonly<{
  hookSpecificOutput: Readonly<{ hookEventName: Event; additionalContext: string }>;
}>;

/**
 * Lets the tool call run without asking.
 * @param {string} reason Why the call may run.
 * @returns {HookOutput<"PreToolUse">} The answer to PreToolUse.
 */
export const allow = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    permissionDecisionReason: reason,
  },
});

/**
 * Stops the tool call.
 * @param {string} reason Why the call stops, which Claude reads.
 * @returns {HookOutput<"PreToolUse">} The answer to PreToolUse.
 */
export const deny = (reason: string): HookOutput<"PreToolUse"> => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  },
});

/**
 * Adds text to what Claude reads after the event.
 * @param {Event} event The event the hook answers.
 * @param {string} text The text for Claude.
 * @returns {ContextAnswer<Event>} The answer to the event.
 */
export const addContext = <Event extends ContextEvent>(
  event: Event,
  text: string,
): ContextAnswer<Event> => ({
  hookSpecificOutput: { hookEventName: event, additionalContext: text },
});
