import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, String as Str, pipe } from "effect";

import { collectToolCalls } from "./calls.ts";
import { HistoryTooLarge, fitState } from "./state.ts";
import type { FitOptions, Message } from "./types.ts";

/**
 * Number of latest messages kept untouched while fitting the history.
 * @hime5 node-repo.test.state.recent
 */
const RECENT = 1;

/**
 * Token limit large enough for the whole test conversation to fit as it is.
 * @hime5 node-repo.test.state.roomy
 */
const ROOMY = 10_000;

/**
 * Token limit that forces old tool calls to be compacted before the history fits.
 * @hime5 node-repo.test.state.tight
 */
const TIGHT = 800;

/**
 * Token limit that even the fully merged history cannot meet, so fitting fails.
 * @hime5 node-repo.test.state.too-small
 */
const TOO_SMALL = 100;

/**
 * Count of tool calls in the test conversation, also the length of each tool result.
 * @hime5 node-repo.test.state.many
 */
const MANY = 12;

/** A plain user message with no tool traffic. */
const user = (text: string): Message => ({ role: "user", text, toolUses: [], toolResults: [] });

/**
 * Assistant message that reads a file through a tool, followed by the user message carrying its
 * result.
 */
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

/**
 * Conversation that states a goal, makes a run of file reads and ends with another request, used to
 * fit at different limits.
 * @hime5 node-repo.test.state.conversation
 */
const conversation: readonly Message[] = [
  user("Fix the parser"),
  ...pipe(
    Arr.makeBy(MANY, (index) => `t${String(index)}`),
    Arr.flatMap(called),
  ),
  user("Now run the tests"),
];

/** Fitting settings with the given token limit, keeping the latest message. */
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
