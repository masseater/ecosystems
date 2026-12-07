import type {
  HookEvent as SdkHookEvent,
  HookInput as SdkHookInput,
} from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { HookInputs } from "./events.ts";
import type { HookEvent, HookInput } from "./events.ts";

/** Hook input the Agent SDK declares for one event. */
type SdkInput<Event extends SdkHookEvent> = Extract<SdkHookInput, { hook_event_name: Event }>;

/** Holds true when two object types have exactly the same field names. */
type SameKeys<Left, Right> = [keyof Left] extends [keyof Right]
  ? [keyof Right] extends [keyof Left]
    ? true
    : false
  : false;

/** Events whose local hook input has different fields from the Agent SDK's input. */
type KeyMismatches = {
  [Event in SdkHookEvent]: SameKeys<SdkInput<Event>, HookInput<Event>> extends true ? never : Event;
}[SdkHookEvent];

/** Events whose Agent SDK input the local hook input type does not accept. */
type Rejected = {
  [Event in SdkHookEvent]: SdkInput<Event> extends HookInput<Event> ? never : Event;
}[SdkHookEvent];

/**
 * Checks that decoding a Stop input with a field Claude Code added later succeeds and drops that
 * field.
 * @hime5 agent-effect-plugins.test.events.keeps-unknown-fields
 */
const keepsUnknownFields = Effect.gen(function* keepsUnknownFields() {
  const decoded = yield* Schema.decodeUnknownEffect(HookInputs.Stop)({
    session_id: "s",
    transcript_path: "/t.jsonl",
    cwd: "/",
    hook_event_name: "Stop",
    stop_hook_active: false,
    added_later: "x",
  });

  expect(decoded).toStrictEqual({
    session_id: "s",
    transcript_path: "/t.jsonl",
    cwd: "/",
    hook_event_name: "Stop",
    stop_hook_active: false,
  });
});

describe("HookInputs", () => {
  it("has one schema for each event of the Agent SDK", () => {
    expectTypeOf<HookEvent>().toEqualTypeOf<SdkHookEvent>();
  });

  it("has the fields of the Agent SDK's input for each event", () => {
    expectTypeOf<KeyMismatches>().toBeNever();
  });

  it("accepts every input the Agent SDK describes", () => {
    expectTypeOf<Rejected>().toBeNever();
  });

  it.effect(
    "keeps decoding when Claude Code sends a field it does not know",
    () => keepsUnknownFields,
  );
});
