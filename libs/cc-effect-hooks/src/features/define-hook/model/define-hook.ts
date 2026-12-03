import type { Effect } from "effect";

import type { HookEvent, HookInput, ToolEvent } from "#/entities/hook-input/index.ts";
import type { HookOutput } from "#/entities/hook-output/index.ts";
import type { ToolInput, ToolName } from "#/entities/tool-input/index.ts";

/** When a hook runs for one event: the tools or matcher it is limited to and its timeout. */
export type Trigger<Event extends HookEvent> = Readonly<{
  /** The seconds Claude Code waits before it stops the hook, for this event only. */
  timeout?: number;
}> &
  (Event extends ToolEvent
    ? Readonly<
        | { tools: readonly [ToolName, ...ToolName[]]; matcher?: never }
        | { matcher?: string; tools?: never }
      >
    : Readonly<{ matcher?: string; tools?: never }>);

/** The events a hook runs for, each with its trigger. */
export type Triggers = Readonly<{ [Event in HookEvent]?: Trigger<Event> }>;

/** A tool event's input for one named tool. */
export type Named<Event extends ToolEvent, Name extends ToolName> = Name extends ToolName
  ? Omit<HookInput<Event>, "tool_name" | "tool_input"> &
      Readonly<{ tool_name: Name; tool_input: ToolInput<Name> }>
  : never;

/** The input of one event, with the tool inputs its trigger names. */
export type InputFor<Event extends HookEvent, Of> = Event extends ToolEvent
  ? Of extends Readonly<{ tools: readonly (infer Name extends ToolName)[] }>
    ? Named<Event, Name>
    : HookInput<Event>
  : HookInput<Event>;

/** The events a hook runs for. */
export type EventsOf<On extends Triggers> = keyof On & HookEvent;

/** What the hook receives: the input of one of its events, with tool inputs typed. */
export type InputOf<On extends Triggers> = {
  [Event in EventsOf<On>]: InputFor<Event, On[Event]>;
}[EventsOf<On>];

/** What the hook may answer: the answer to one of its events. */
export type OutputOf<On extends Triggers> = HookOutput<EventsOf<On>>;

/** A hook: the module it lives in, the events it runs for and what it does. */
export type Hook<On extends Triggers, Failure, Requirements> = Readonly<{
  /** The hook's own module, as `import.meta.url`; the command in hooks.json runs it. */
  entry: string;
  on: On;
  /** The seconds Claude Code waits before it stops the hook. */
  timeout?: number;
  /** Options for node before the module, such as `--use-env-proxy`. */
  node?: readonly string[];
  run: (input: InputOf<On>) => Effect.Effect<OutputOf<On>, Failure, Requirements>;
}>;

/** Any hook, whatever its events and effects. */
export type AnyHook = Readonly<{
  entry: string;
  on: Triggers;
  timeout?: number;
  node?: readonly string[];
}>;

/**
 * Defines a hook, typing its input from the events and tools it runs for.
 * @param {Hook<On, Failure, Requirements>} hook The hook's module, events and handler.
 * @returns {Hook<On, Failure, Requirements>} The same hook, with its types inferred.
 */
export const defineHook = <const On extends Triggers, Failure = never, Requirements = never>(
  hook: Hook<On, Failure, Requirements>,
): Hook<On, Failure, Requirements> => hook;
