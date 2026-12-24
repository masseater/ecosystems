import type { Effect } from "effect";

import type { HookEvent, HookInput, ToolEvent } from "./events.ts";
import type { HookOutput } from "./outputs.ts";
import type { ToolInput, ToolName } from "./tools.ts";

export type Trigger<Event extends HookEvent> = Readonly<{
  timeout?: number;
}> &
  (Event extends ToolEvent
    ? Readonly<
        | { tools: readonly [ToolName, ...ToolName[]]; matcher?: never }
        | { matcher?: string; tools?: never }
      >
    : Readonly<{ matcher?: string; tools?: never }>);

/** @hime5 agent-effect-plugins.define-hook.triggers */
export type Triggers = Readonly<{ [Event in HookEvent]?: Trigger<Event> }>;

export type Named<Event extends ToolEvent, Name extends ToolName> = Name extends ToolName
  ? Omit<HookInput<Event>, "tool_name" | "tool_input"> &
      Readonly<{ tool_name: Name; tool_input: ToolInput<Name> }>
  : never;

export type InputFor<Event extends HookEvent, Of> = Event extends ToolEvent
  ? Of extends Readonly<{ tools: readonly (infer Name extends ToolName)[] }>
    ? Named<Event, Name>
    : HookInput<Event>
  : HookInput<Event>;

export type EventsOf<On extends Triggers> = keyof On & HookEvent;

export type InputOf<On extends Triggers> = {
  [Event in EventsOf<On>]: InputFor<Event, On[Event]>;
}[EventsOf<On>];

export type OutputOf<On extends Triggers> = HookOutput<EventsOf<On>>;

export type Hook<On extends Triggers, Failure, Requirements> = Readonly<{
  entry: string;
  on: On;

  timeout?: number;

  node?: readonly string[];
  command?: readonly [string, ...string[]];
  async?: boolean;
  onFailure?: "block";
  run: (input: InputOf<On>) => Effect.Effect<OutputOf<On>, Failure, Requirements>;
}>;

/** @hime5 agent-effect-plugins.define-hook.any-hook */
export type AnyHook = Readonly<{
  entry: string;
  on: Triggers;
  timeout?: number;
  node?: readonly string[];
  command?: readonly [string, ...string[]];
  async?: boolean;
  onFailure?: "block";
}>;

export const defineHook = <const On extends Triggers, Failure = never, Requirements = never>(
  hook: Hook<On, Failure, Requirements>,
): Hook<On, Failure, Requirements> => hook;
