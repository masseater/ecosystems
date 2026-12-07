import type { Effect } from "effect";

import type { HookEvent, HookInput, ToolEvent } from "./events.ts";
import type { HookOutput } from "./outputs.ts";
import type { ToolInput, ToolName } from "./tools.ts";

/**
 * When a hook fires for one event: a timeout, plus either a list of tools or a matcher pattern for
 * tool events.
 */
export type Trigger<Event extends HookEvent> = Readonly<{
  timeout?: number;
}> &
  (Event extends ToolEvent
    ? Readonly<
        | { tools: readonly [ToolName, ...ToolName[]]; matcher?: never }
        | { matcher?: string; tools?: never }
      >
    : Readonly<{ matcher?: string; tools?: never }>);

/** Map from each hook event a hook subscribes to onto the conditions that fire it. */
export type Triggers = Readonly<{ [Event in HookEvent]?: Trigger<Event> }>;

/** Payload of a tool event narrowed to one listed tool, with that tool's typed input. */
export type Named<Event extends ToolEvent, Name extends ToolName> = Name extends ToolName
  ? Omit<HookInput<Event>, "tool_name" | "tool_input"> &
      Readonly<{ tool_name: Name; tool_input: ToolInput<Name> }>
  : never;

/** Payload a hook sees for one event, narrowed to the listed tools when the trigger names them. */
export type InputFor<Event extends HookEvent, Of> = Event extends ToolEvent
  ? Of extends Readonly<{ tools: readonly (infer Name extends ToolName)[] }>
    ? Named<Event, Name>
    : HookInput<Event>
  : HookInput<Event>;

/** Hook events a set of triggers subscribes to. */
export type EventsOf<On extends Triggers> = keyof On & HookEvent;

/** Union of the payloads a hook can receive across all the events it subscribes to. */
export type InputOf<On extends Triggers> = {
  [Event in EventsOf<On>]: InputFor<Event, On[Event]>;
}[EventsOf<On>];

/** Answer a hook may give for the events it subscribes to. */
export type OutputOf<On extends Triggers> = HookOutput<EventsOf<On>>;

/**
 * Complete hook definition: its entry module, its triggers, how it is launched, and the Effect that
 * answers each payload.
 */
export type Hook<On extends Triggers, Failure, Requirements> = Readonly<{
  entry: string;
  on: On;

  timeout?: number;

  node?: readonly string[];
  command?: readonly [string, ...string[]];
  async?: boolean;
  run: (input: InputOf<On>) => Effect.Effect<OutputOf<On>, Failure, Requirements>;
}>;

/** Hook definition without its handler, used where only the registration settings matter. */
export type AnyHook = Readonly<{
  entry: string;
  on: Triggers;
  timeout?: number;
  node?: readonly string[];
  command?: readonly [string, ...string[]];
  async?: boolean;
}>;

/**
 * Declares a hook while keeping its triggers literal, so the handler's input and output are typed
 * from them.
 */
export const defineHook = <const On extends Triggers, Failure = never, Requirements = never>(
  hook: Hook<On, Failure, Requirements>,
): Hook<On, Failure, Requirements> => hook;
