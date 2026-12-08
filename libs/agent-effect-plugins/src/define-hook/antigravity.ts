import { Array as Arr, Option, Predicate, Record, String as Str, pipe } from "effect";

import { claudeToolInputOf, claudeToolOf } from "#/antigravity/index.ts";
import type { AntigravityInput, AntigravityOutput } from "#/antigravity/index.ts";
import type { HookEvent, HookOutput } from "#/claude/index.ts";

/**
 * Loose object of input or output fields passed between the Antigravity and Claude hook formats.
 */
type Fields = Readonly<Record<string, unknown>>;

/** Claude hook output of any event. */
type AnyOutput = HookOutput<HookEvent>;

/** Converts a Claude hook's output into the reply Antigravity expects, given the original input. */
type Answer = (output: AnyOutput, input: AntigravityInput) => AntigravityOutput;

/**
 * Antigravity hook events and the Claude events a hook written for Claude handles for them.
 * @hime5 agent-effect-plugins.antigravity.events
 */
const EVENTS: Readonly<Record<string, HookEvent>> = {
  SessionStart: "SessionStart",
  PreToolUse: "PreToolUse",
  PostToolUse: "PostToolUse",
  PreInvocation: "UserPromptSubmit",
  Stop: "Stop",
};

/**
 * Antigravity reply that changes nothing.
 * @hime5 agent-effect-plugins.antigravity.silent
 */
const SILENT: AntigravityOutput = {};

/**
 * Antigravity reply that lets a tool call go ahead.
 * @hime5 agent-effect-plugins.antigravity.allow
 */
const ALLOW: AntigravityOutput = { decision: "allow" };

/**
 * Claude permission decisions mapped to Antigravity ones, with defer treated as allow.
 * @hime5 agent-effect-plugins.antigravity.decisions
 */
const DECISIONS: Readonly<Record<string, NonNullable<AntigravityOutput["decision"]>>> = {
  allow: "allow",
  deny: "deny",
  ask: "ask",
  defer: "allow",
};

/** Claude event that handles an Antigravity event, if any. */
export const claudeEventOf = (event: string): Option.Option<HookEvent> => Record.get(EVENTS, event);

/** Drops empty text. */
const nonEmpty = (text: Option.Option<string>): Option.Option<string> =>
  pipe(text, Option.filter(Str.isNonEmpty));

/**
 * Object with one field when the value is present, otherwise empty, for spreading into a record.
 */
const fieldOf = <Value>(key: string, value: Option.Option<Value>): Fields =>
  Option.match(value, { onNone: () => ({}), onSome: (found) => ({ [key]: found }) });

/** Working folder of an Antigravity call, falling back to its first workspace path. */
const cwdOf = (input: AntigravityInput): string =>
  pipe(
    nonEmpty(Option.fromUndefinedOr(input.cwd)),
    Option.orElse(() => Arr.head(input.workspacePaths ?? [])),
    Option.getOrElse(() => ""),
  );

/** Claude tool fields built from an Antigravity tool call, with names and inputs translated. */
const toolCallOf = (input: AntigravityInput): Fields => {
  const call = input.toolCall ?? { id: "", name: "" };
  const args = call.args ?? {};
  return {
    tool_name: claudeToolOf(call.name, args),
    tool_input: claudeToolInputOf(call.name, args),
    tool_use_id: call.id,
  };
};

/** Claude post-tool fields, carrying the Antigravity error as the tool response. */
const responseOf = (input: AntigravityInput): Fields => ({
  ...toolCallOf(input),
  tool_response: fieldOf("error", nonEmpty(Option.fromUndefinedOr(input.error))),
});

/**
 * Event-specific Claude input fields built from an Antigravity input for each supported event.
 * @hime5 agent-effect-plugins.antigravity.fields
 */
const FIELDS: Readonly<Partial<Record<HookEvent, (input: AntigravityInput) => Fields>>> = {
  SessionStart: (input) => ({
    source: "startup",
    ...fieldOf("model", Option.fromUndefinedOr(input.modelName)),
  }),
  UserPromptSubmit: (input) => ({ prompt: input.lastUserInput ?? "" }),
  Stop: (input) => ({ stop_hook_active: input.continuationActive ?? false }),
  PreToolUse: toolCallOf,
  PostToolUse: responseOf,
};

/** Builds the Claude hook input a hook expects from an Antigravity hook call. */
export const claudeInputOf = (
  input: AntigravityInput,
  event: HookEvent,
): Readonly<Record<string, unknown>> => ({
  session_id: input.conversationId ?? "",
  transcript_path: input.transcriptPath ?? "",
  cwd: cwdOf(input),
  hook_event_name: event,
  ...pipe(
    Option.fromUndefinedOr(FIELDS[event]),
    Option.map((fields) => fields(input)),
    Option.getOrElse(() => ({})),
  ),
});

/**
 * Reply per event when a hook says nothing, allowing tool calls explicitly.
 * @hime5 agent-effect-plugins.antigravity.neutral
 */
const NEUTRAL: Readonly<Partial<Record<HookEvent, AntigravityOutput>>> = { PreToolUse: ALLOW };

/** Antigravity reply for an event whose hook produced no output. */
export const neutralOutputOf = (event: HookEvent): AntigravityOutput => NEUTRAL[event] ?? SILENT;

/** Reads a text field from the event-specific part of a Claude hook output. */
const specificField = (output: AnyOutput, key: string): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(output.hookSpecificOutput),
    Option.filter(Predicate.hasProperty(key)),
    Option.map((specific) => specific[key]),
    Option.filter(Predicate.isString),
  );

/** Additional context a Claude hook wants added, when not empty. */
const contextOf = (output: AnyOutput): Option.Option<string> =>
  nonEmpty(specificField(output, "additionalContext"));

/** Antigravity reply that injects text as a system message. */
const injected = (text: string): AntigravityOutput => ({
  injectSteps: [{ systemMessage: { systemMessage: text } }],
});

/** Antigravity reply that shows the reason to the user and ends the turn. */
const terminated = (reason: string): AntigravityOutput => ({
  injectSteps: [{ errorMessage: { userMessage: reason } }],
  terminationBehavior: "terminate",
});

/** Reason a Claude hook gave for blocking or stopping. */
const reasonOf = (output: AnyOutput): string => output.reason ?? output.stopReason ?? "";

/** Antigravity decision from a Claude permission decision, with its reason. */
const permissionOf = (output: AnyOutput): Option.Option<AntigravityOutput> =>
  pipe(
    specificField(output, "permissionDecision"),
    Option.flatMap((decision) => Record.get(DECISIONS, decision)),
    Option.map((decision) => ({
      decision,
      ...fieldOf(
        "reason",
        Option.firstSomeOf([
          specificField(output, "permissionDecisionReason"),
          Option.fromUndefinedOr(output.reason),
        ]),
      ),
    })),
  );

/** Antigravity decision from the older Claude block decision, allowing otherwise. */
const legacyDecisionOf = (output: AnyOutput): AntigravityOutput =>
  Option.match(
    Option.liftPredicate(output, ({ decision }) => decision === "block"),
    { onNone: () => ALLOW, onSome: (found) => ({ decision: "deny", reason: reasonOf(found) }) },
  );

/**
 * Antigravity reply to a blocked stop: continue with the reason unless a continuation is already
 * running.
 */
const stopAnswer = (input: AntigravityInput, reason: string): AntigravityOutput =>
  Option.match(
    Option.liftPredicate(input, ({ continuationActive }) => continuationActive === true),
    { onNone: () => ({ decision: "continue", reason }), onSome: () => SILENT },
  );

/** Antigravity reply that injects a hook's additional context, if any. */
const contextAnswer: Answer = (output) =>
  Option.match(contextOf(output), { onNone: () => SILENT, onSome: injected });

/** Tells whether a Claude output blocks the prompt or asks to stop. */
const blocks = (output: AnyOutput): boolean =>
  output.decision === "block" || output.continue === false;

/**
 * How each supported event's Claude output becomes an Antigravity reply.
 * @hime5 agent-effect-plugins.antigravity.answers
 */
const ANSWERS: Readonly<Partial<Record<HookEvent, Answer>>> = {
  PreToolUse: (output) => Option.getOrElse(permissionOf(output), () => legacyDecisionOf(output)),
  UserPromptSubmit: (output, input) =>
    Option.match(Option.liftPredicate(output, blocks), {
      onNone: () => contextAnswer(output, input),
      onSome: (found) => terminated(reasonOf(found)),
    }),
  SessionStart: contextAnswer,
  Stop: (output, input) =>
    Option.match(
      Option.liftPredicate(output, ({ decision }) => decision === "block"),
      { onNone: () => SILENT, onSome: (found) => stopAnswer(input, reasonOf(found)) },
    ),
};

/** Translates a Claude hook output into the Antigravity reply for the event. */
export const antigravityOutputOf = (
  event: HookEvent,
  output: HookOutput<HookEvent>,
  input: AntigravityInput,
): AntigravityOutput =>
  pipe(
    Option.fromUndefinedOr(ANSWERS[event]),
    Option.map((answer) => answer(output, input)),
    Option.getOrElse(() => SILENT),
  );

/**
 * Antigravity reply per event when a hook blocks with a reason, such as a failure.
 * @hime5 agent-effect-plugins.antigravity.blocked
 */
const BLOCKED: Readonly<
  Partial<Record<HookEvent, (reason: string, input: AntigravityInput) => AntigravityOutput>>
> = {
  PreToolUse: (reason) => ({ decision: "deny", reason }),
  UserPromptSubmit: terminated,
  Stop: (reason, input) => stopAnswer(input, reason),
};

/**
 * Antigravity reply that blocks an event with a reason, or nothing for events that cannot be
 * blocked.
 */
export const blockedOutputOf = (
  event: HookEvent,
  reason: string,
  input: AntigravityInput,
): AntigravityOutput =>
  pipe(
    Option.fromUndefinedOr(BLOCKED[event]),
    Option.map((blocked) => blocked(reason, input)),
    Option.getOrElse(() => SILENT),
  );
