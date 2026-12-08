import type { SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import { describe, expectTypeOf, it } from "@effect/vitest";

import type { HookSpecificOutputs, HookOutputSchema } from "./outputs.ts";

/** Event-specific part of a hook answer as the Agent SDK declares it. */
type SdkSpecific = NonNullable<SyncHookJSONOutput["hookSpecificOutput"]>;

/** Hook events that have an event-specific answer in the Agent SDK. */
type SdkSpecificEvent = SdkSpecific["hookEventName"];

/** Schemas this package declares for each event-specific hook answer. */
type Ours = typeof HookSpecificOutputs;

/** True when two object types have exactly the same fields. */
type SameKeys<Left, Right> = [keyof Left] extends [keyof Right]
  ? [keyof Right] extends [keyof Left]
    ? true
    : false
  : false;

/** Events whose SDK answer differs in shape or fields from the schema here, expected to be none. */
type Mismatches = {
  [Event in SdkSpecificEvent]: Extract<
    SdkSpecific,
    { hookEventName: Event }
  > extends Ours[Event]["Type"]
    ? SameKeys<Extract<SdkSpecific, { hookEventName: Event }>, Ours[Event]["Type"]> extends true
      ? never
      : Event
    : Event;
}[SdkSpecificEvent];

describe("HookSpecificOutputs", () => {
  it("has the event-specific answers of the Agent SDK", () => {
    expectTypeOf<keyof Ours>().toEqualTypeOf<SdkSpecificEvent>();
    expectTypeOf<Mismatches>().toBeNever();
  });

  it("has the common fields of the Agent SDK's answer", () => {
    expectTypeOf<keyof (typeof HookOutputSchema)["Type"]>().toEqualTypeOf<
      keyof SyncHookJSONOutput
    >();
  });
});
