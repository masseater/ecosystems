import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { estimateTokens, finishedCalls, fitHistory } from "./index.ts";

type Message = Parameters<typeof fitHistory>[0][number];

/** @hime5 agent-effect-plugins.test.history.roomy */
const ROOMY = 100_000;

/** @hime5 agent-effect-plugins.test.history.recent */
const RECENT = 1;

/** @hime5 agent-effect-plugins.test.history.second */
const SECOND = 1;

/** @hime5 agent-effect-plugins.test.history.short-inputs */
const SHORT_INPUTS = 150;

/** @hime5 agent-effect-plugins.test.history.collapsing */
const COLLAPSING = 250;

/** @hime5 agent-effect-plugins.test.history.no-room */
const NO_ROOM = 10;

/** @hime5 agent-effect-plugins.test.history.most */
const MOST = 0.8;

/** @hime5 agent-effect-plugins.test.history.less-than-half */
const LESS_THAN_HALF = 0.45;

/** @hime5 agent-effect-plugins.test.history.none */
const NONE = 0;

/** @hime5 agent-effect-plugins.test.history.many */
const MANY = 40;

/** @hime5 agent-effect-plugins.test.history.long-text */
const LONG_TEXT = 300;

/** @hime5 agent-effect-plugins.test.history.long-input */
const LONG_INPUT = 5000;

const said = (role: Message["role"], text: string): Message => ({ role, text, toolUses: [] });

const called = (id: string, input: Readonly<Record<string, unknown>>): Message => ({
  role: "assistant",
  text: "",
  toolUses: [{ tool_use_id: id, tool: "Read", input }],
});

const finished = (id: string, text: string, isError: boolean): Message => ({
  role: "user",
  text: "",
  toolUses: [],
  toolResults: [{ tool_use_id: id, text, isError }],
});

/** @hime5 agent-effect-plugins.test.history.calls */
const calls: readonly Message[] = [
  said("user", "start"),
  ...pipe(
    Arr.makeBy(MANY, String),
    Arr.flatMap((id) => [
      called(id, { file_path: `/repo/src/module-${id}.ts` }),
      finished(id, "x", false),
    ]),
  ),
  said("assistant", "done"),
];

const long = (name: string): string => `${name} ${Str.repeat(LONG_TEXT)("lorem ipsum ")}`;

/** @hime5 agent-effect-plugins.test.history.texts */
const texts: readonly Message[] = [
  said("user", long("first")),
  said("assistant", long("second")),
  said("user", long("third")),
  said("user", "latest"),
];

const within = (messages: readonly Message[], maxTokens: number): ReturnType<typeof fitHistory> =>
  fitHistory(messages, { maxTokens, recent: RECENT });

describe("estimateTokens", () => {
  it.each([
    { text: "", tokens: 0 },
    { text: "hello world", tokens: 2 },
    { text: "internationalization", tokens: 4 },
    { text: "12345678", tokens: 4 },
    { text: "a = 1;", tokens: 4 },
  ])("charges $tokens tokens for $text", ({ text, tokens }) => {
    expect(estimateTokens(text)).toBe(tokens);
  });
});

describe("finishedCalls", () => {
  it("numbers the calls that have a result and pins the recent ones", () => {
    const found = finishedCalls(
      [
        said("user", "start"),
        called("a", {}),
        finished("a", "text", false),
        called("pending", {}),
        called("b", {}),
        finished("b", "", true),
      ],
      RECENT,
    );

    expect(found).toStrictEqual([
      {
        id: "t1",
        tool_use_id: "a",
        tool: "Read",
        input: {},
        callIndex: 1,
        resultIndex: 2,
        resultChars: 4,
        isError: false,
        pinned: false,
      },
      {
        id: "t2",
        tool_use_id: "b",
        tool: "Read",
        input: {},
        callIndex: 4,
        resultIndex: 5,
        resultChars: 0,
        isError: true,
        pinned: true,
      },
    ]);
  });
});

describe("fitHistory", () => {
  it.effect("replaces each result with a note and leaves out empty messages", () =>
    Effect.gen(function* whole() {
      const { history, stage } = yield* within(
        [said("user", "start"), called("a", { file_path: "a.ts" }), finished("a", "text", true)],
        ROOMY,
      );

      expect(stage).toBe("full");
      expect(history).toStrictEqual([
        { index: 0, role: "user", text: "start" },
        {
          index: 1,
          role: "assistant",
          text: "",
          tool_calls: [
            {
              id: "t1",
              tool: "Read",
              input: '{"file_path":"a.ts"}',
              result: "error, 4 chars (omitted)",
            },
          ],
        },
      ]);
    }),
  );

  it.effect("cuts tool inputs before message texts", () =>
    Effect.gen(function* inputs() {
      const { history, stage, tokens } = yield* within(
        [
          said("user", "start"),
          called("a", { content: Str.repeat(LONG_INPUT)("x") }),
          finished("a", "ok", false),
        ],
        SHORT_INPUTS,
      );

      expect(stage).toBe("inputs<=200");
      expect(tokens).toBeLessThanOrEqual(SHORT_INPUTS);
      expect(Arr.head(history)).toStrictEqual(
        Option.some({ index: 0, role: "user", text: "start" }),
      );
    }),
  );
});

describe("fitHistory with long texts", () => {
  it.effect("abridges the oldest texts, then leaves only their length", () =>
    Effect.gen(function* shortened() {
      const full = yield* within(texts, ROOMY);
      const abridged = yield* within(texts, full.tokens * MOST);
      const collapsed = yield* within(texts, COLLAPSING);

      expect([abridged.stage, collapsed.stage]).toStrictEqual([
        "texts abridged",
        "old messages collapsed",
      ]);
      expect(
        pipe(
          abridged.history,
          Arr.map(({ text }) => Str.includes("chars omitted")(text)),
        ),
      ).toStrictEqual([false, true, false, false]);
      expect(Arr.get(collapsed.history, SECOND)).toStrictEqual(
        Option.some({ index: 1, role: "assistant", text: "[… 3607 chars omitted …]" }),
      );
    }),
  );
});

describe("fitHistory with many calls", () => {
  it.effect("shrinks old calls to one line each, then merges them", () =>
    Effect.gen(function* lines() {
      const full = yield* within(calls, ROOMY);
      const compacted = yield* within(calls, full.tokens * MOST);
      const merged = yield* within(calls, full.tokens * LESS_THAN_HALF);

      expect([compacted.stage, merged.stage]).toStrictEqual([
        "old calls compacted",
        "old calls merged",
      ]);
      expect(Arr.get(compacted.history, SECOND)).toStrictEqual(
        Option.some({
          index: 1,
          role: "assistant",
          text: "",
          tool_calls: ["t1 Read file_path=/repo/src/module-0.ts → ok 1ch"],
        }),
      );
      expect(
        pipe(
          merged.history,
          Arr.map(({ text, tool_calls: own = [] }) => [text, own.length]),
        ),
      ).toStrictEqual([
        ["start", NONE],
        ["", MANY],
        ["done", NONE],
      ]);
    }),
  );
});

describe("fitHistory without room", () => {
  it.effect("fails with its size when the pinned messages alone do not fit", () =>
    Effect.gen(function* tooLarge() {
      const failure = yield* Effect.flip(within(Arr.take(texts, RECENT), NO_ROOM));

      expect(failure).toMatchObject({ _tag: "HistoryTooLarge", maxTokens: NO_ROOM });
      expect(failure.tokens).toBeGreaterThan(NO_ROOM);
    }),
  );
});
