import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, String as Str, pipe } from "effect";

import { collectToolCalls } from "./calls.ts";
import { HistoryTooLarge, fitState } from "./state.ts";
import type { FitOptions, Message } from "./types.ts";

/** @hime5 node-repo.test.state.recent Number of latest messages kept untouched while fitting the history. */
const RECENT = 1;

/** @hime5 node-repo.test.state.roomy Token limit large enough for the whole test conversation to fit as it is. */
const ROOMY = 10_000;

/** @hime5 node-repo.test.state.tight Token limit that forces old tool calls to be compacted before the history fits. */
const TIGHT = 800;

/** @hime5 node-repo.test.state.too-small Token limit that even the fully merged history cannot meet, so fitting fails. */
const TOO_SMALL = 100;

/** @hime5 node-repo.test.state.many Count of tool calls in the test conversation, also the length of each tool result. */
const MANY = 12;

const user = (text: string): Message => ({ role: "user", text, toolUses: [], toolResults: [] });

const called = (id: string): readonly Message[] => [
  {
    role: "assistant",
    text: "",
    toolUses: [{ tool_use_id: id, tool: "Read", input: { file_path: `src/${id}.ts` } }],
    toolResults: [],
  },
  {
    role: "user",
    text: "",
    toolUses: [],
    toolResults: [{ tool_use_id: id, text: Str.repeat(MANY)("x"), isError: false }],
  },
];

/** @hime5 node-repo.test.state.conversation Conversation that states a goal, makes a run of file reads and ends with another request, used to fit at different limits. */
const conversation: readonly Message[] = [
  user("Fix the parser"),
  ...pipe(
    Arr.makeBy(MANY, (index) => `t${String(index)}`),
    Arr.flatMap(called),
  ),
  user("Now run the tests"),
];

const options = (maxStateTokens: number): FitOptions => ({
  maxStateTokens,
  preserveRecentMessages: RECENT,
  goal: "",
});

describe("fitState", () => {
  it.effect("keeps the whole history when it fits and takes the goal from the user", () =>
    Effect.gen(function* whole() {
      const calls = collectToolCalls(conversation, RECENT);
      const fitted = yield* fitState(conversation, calls, options(ROOMY));

      expect([fitted.stage, fitted.state.goal, calls.length]).toStrictEqual([
        "full",
        "Fix the parser\nNow run the tests",
        MANY,
      ]);
    }),
  );

  it.effect("shrinks old calls until the history fits the limit", () =>
    Effect.gen(function* shrinks() {
      const calls = collectToolCalls(conversation, RECENT);
      const fitted = yield* fitState(conversation, calls, options(TIGHT));

      expect([fitted.stage, fitted.tokens <= TIGHT]).toStrictEqual(["old calls compacted", true]);
    }),
  );

  it.effect("fails when even the merged history is over the limit", () =>
    Effect.gen(function* fails() {
      const calls = collectToolCalls(conversation, RECENT);
      const failure = yield* Effect.flip(fitState(conversation, calls, options(TOO_SMALL)));

      expect(failure).toBeInstanceOf(HistoryTooLarge);
    }),
  );
});
