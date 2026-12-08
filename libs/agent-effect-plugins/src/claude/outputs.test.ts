import type { SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import { describe, expectTypeOf, it } from "@effect/vitest";

import type { HookSpecificOutputs, HookOutputSchema } from "./outputs.ts";

/** @hime5 agent-effect-plugins.test.outputs.sdk-specific */
type SdkSpecific = NonNullable<SyncHookJSONOutput["hookSpecificOutput"]>;

/** @hime5 agent-effect-plugins.test.outputs.sdk-specific-event */
type SdkSpecificEvent = SdkSpecific["hookEventName"];

type Ours = typeof HookSpecificOutputs;

type SameKeys<Left, Right> = [keyof Left] extends [keyof Right]
  ? [keyof Right] extends [keyof Left]
    ? true
    : false
  : false;

/** @hime5 agent-effect-plugins.test.outputs.mismatches */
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
