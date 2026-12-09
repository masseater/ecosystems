import { Array as Arr, Option, Predicate, Record, String as Str, pipe } from "effect";

import { FLAT_EVENT, TOOL_EVENT, claudeToolInputOf, claudeToolOf } from "#/antigravity/index.ts";
import type { AntigravityInput, AntigravityOutput } from "#/antigravity/index.ts";
import type { HookEvent, HookOutput } from "#/claude/index.ts";

/** @hime5 agent-effect-plugins.antigravity.fields-type */
type Fields = Readonly<Record<string, unknown>>;

/** @hime5 agent-effect-plugins.antigravity.any-output */
type AnyOutput = HookOutput<HookEvent>;

/** @hime5 agent-effect-plugins.antigravity.answer */
type Answer = (output: AnyOutput, input: AntigravityInput) => AntigravityOutput;

/** @hime5 agent-effect-plugins.antigravity.user-prompt-submit */
const USER_PROMPT_SUBMIT = "UserPromptSubmit";

const EVENTS: Readonly<Record<string, HookEvent>> = {
  [FLAT_EVENT.SessionStart]: FLAT_EVENT.SessionStart,
  [TOOL_EVENT.PreToolUse]: TOOL_EVENT.PreToolUse,
  [TOOL_EVENT.PostToolUse]: TOOL_EVENT.PostToolUse,
  [FLAT_EVENT.PreInvocation]: USER_PROMPT_SUBMIT,
  [FLAT_EVENT.Stop]: FLAT_EVENT.Stop,
};

/** @hime5 agent-effect-plugins.antigravity.silent */
const SILENT: AntigravityOutput = {};

/** @hime5 agent-effect-plugins.antigravity.allow */
const ALLOW: AntigravityOutput = { decision: "allow" };

/** @hime5 agent-effect-plugins.antigravity.decisions */
const DECISIONS: Readonly<Record<string, NonNullable<AntigravityOutput["decision"]>>> = {
  allow: "allow",
  deny: "deny",
  ask: "ask",
  defer: "allow",
};

export const claudeEventOf = (event: string): Option.Option<HookEvent> => Record.get(EVENTS, event);

const nonEmpty = (text: Option.Option<string>): Option.Option<string> =>
  pipe(text, Option.filter(Str.isNonEmpty));

const fieldOf = <Value>(key: string, value: Option.Option<Value>): Fields =>
  Option.match(value, { onNone: () => ({}), onSome: (found) => ({ [key]: found }) });

const cwdOf = (input: AntigravityInput): string =>
  pipe(
    nonEmpty(Option.fromUndefinedOr(input.cwd)),
    Option.orElse(() => Arr.head(input.workspacePaths ?? [])),
    Option.getOrElse(() => ""),
  );

const toolCallOf = (input: AntigravityInput): Fields => {
  const call = input.toolCall ?? { id: "", name: "" };
  const args = call.args ?? {};
  return {
    tool_name: claudeToolOf(call.name, args),
    tool_input: claudeToolInputOf(call.name, args),
    tool_use_id: call.id,
  };
};

const responseOf = (input: AntigravityInput): Fields => ({
  ...toolCallOf(input),
  tool_response: fieldOf("error", nonEmpty(Option.fromUndefinedOr(input.error))),
});

/** @hime5 agent-effect-plugins.antigravity.fields */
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

/** @hime5 agent-effect-plugins.antigravity.neutral */
const NEUTRAL: Readonly<Partial<Record<HookEvent, AntigravityOutput>>> = { PreToolUse: ALLOW };

export const neutralOutputOf = (event: HookEvent): AntigravityOutput => NEUTRAL[event] ?? SILENT;

const specificField = (output: AnyOutput, key: string): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(output.hookSpecificOutput),
    Option.filter(Predicate.hasProperty(key)),
    Option.map((specific) => specific[key]),
    Option.filter(Predicate.isString),
  );

const contextOf = (output: AnyOutput): Option.Option<string> =>
  nonEmpty(specificField(output, "additionalContext"));

const injected = (text: string): AntigravityOutput => ({
  injectSteps: [{ systemMessage: { systemMessage: text } }],
});

const terminated = (reason: string): AntigravityOutput => ({
  injectSteps: [{ errorMessage: { userMessage: reason } }],
  terminationBehavior: "terminate",
});

const reasonOf = (output: AnyOutput): string => output.reason ?? output.stopReason ?? "";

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

const legacyDecisionOf = (output: AnyOutput): AntigravityOutput =>
  Option.match(
    Option.liftPredicate(output, ({ decision }) => decision === "block"),
    { onNone: () => ALLOW, onSome: (found) => ({ decision: "deny", reason: reasonOf(found) }) },
  );

const stopAnswer = (input: AntigravityInput, reason: string): AntigravityOutput =>
  Option.match(
    Option.liftPredicate(input, ({ continuationActive }) => continuationActive === true),
    { onNone: () => ({ decision: "continue", reason }), onSome: () => SILENT },
  );

const contextAnswer: Answer = (output) =>
  Option.match(contextOf(output), { onNone: () => SILENT, onSome: injected });

const blocks = (output: AnyOutput): boolean =>
  output.decision === "block" || output.continue === false;

/** @hime5 agent-effect-plugins.antigravity.answers */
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

/** @hime5 agent-effect-plugins.antigravity.blocked */
const BLOCKED: Readonly<
  Partial<Record<HookEvent, (reason: string, input: AntigravityInput) => AntigravityOutput>>
> = {
  PreToolUse: (reason) => ({ decision: "deny", reason }),
  UserPromptSubmit: terminated,
  Stop: (reason, input) => stopAnswer(input, reason),
};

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
