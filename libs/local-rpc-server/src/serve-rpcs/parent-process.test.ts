import { expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { untilParentExits } from "./parent-process.ts";

/** @hime5 local-rpc-server.test.parent-process.missing-pid */
const MISSING_PID = "2147483646";

/** @hime5 local-rpc-server.test.parent-process.first-pid */
const FIRST_PID = "1";

/** @hime5 local-rpc-server.test.parent-process.short */
const SHORT = "50 millis";

const waited = (parentPid: Option.Option<string>): Effect.Effect<Option.Option<void>> =>
  untilParentExits(parentPid).pipe(Effect.timeoutOption(SHORT));

it.live("waits as long as the parent runs", () =>
  Effect.gen(function* alive() {
    const own = Option.some(globalThis.String(globalThis.process.pid));
    const ended = yield* waited(own);

    expect(ended).toStrictEqual(Option.none());
  }),
);

it.live("waits as long as a parent of another user runs", () =>
  Effect.gen(function* foreign() {
    const ended = yield* waited(Option.some(FIRST_PID));

    expect(ended).toStrictEqual(Option.none());
  }),
);

it.live("ends once the parent is gone", () =>
  Effect.gen(function* gone() {
    const ended = yield* waited(Option.some(MISSING_PID));

    expect(Option.isSome(ended)).toBe(true);
  }),
);

it.live("waits forever without a parent", () =>
  Effect.gen(function* none() {
    const ended = yield* waited(Option.none());

    expect(ended).toStrictEqual(Option.none());
  }),
);
