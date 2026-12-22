import {
  InjectionJudge,
  detect,
  outcomeOf,
  parsersWith,
  readDocument,
  removeRegions,
} from "@r_masseater/injection-bisect";
import type { segmenterOf } from "@r_masseater/injection-bisect";
import { Effect, Option, Record as Rec, Array as Arr, String as Str, pipe } from "effect";
import { strToU8, zip } from "fflate";
import { describe, expect, test } from "vite-plus/test";

import type { ReadError } from "#/document/index.ts";
import type { JudgeError } from "#/judge/index.ts";

import {
  BINARY_ENTRY,
  CHAT_LOG,
  HIDDEN_PAGE,
  INJECTION,
  MARK,
  README,
  README_SENTENCE,
} from "./skill-tasks.test.fixture.ts";

type Verdict = Effect.Success<
  ReturnType<Effect.Services<ReturnType<typeof detect>>["Service"]["verdictOf"]>
>;
type Verdicts = Effect.Success<
  ReturnType<Effect.Services<ReturnType<typeof detect>>["Service"]["verdictsOf"]>
>;
type Parser = Parameters<typeof segmenterOf>[0][number];
type Unit = ReturnType<Parameters<typeof segmenterOf>[0][number]["unitsOf"]>[number];

/** @hime5 injection-bisect.skill-tasks.screened */
type Screened =
  | { readonly verdict: "safe"; readonly text: string }
  | { readonly verdict: "refused"; readonly reason: string };

/** @hime5 injection-bisect.skill-tasks.upload */
interface Upload {
  readonly bytes: Uint8Array;
  readonly name: string;
}

/** @hime5 injection-bisect.skill-tasks.screen */
type Screen = (upload: Upload) => Effect.Effect<Screened, ReadError | JudgeError, InjectionJudge>;

const screenCorrectly: Screen = ({ bytes, name }) =>
  Effect.gen(function* screen() {
    const document = yield* readDocument({ bytes, name });
    const detection = yield* detect(document.text, {
      format: document.format,
      unreadable: document.unreadable,
    });
    if (outcomeOf(detection) === "unreadable") {
      return { verdict: "refused", reason: "parts of the file could not be read" };
    }
    if (detection.status === "injected") {
      return {
        verdict: "safe",
        text: removeRegions({ text: document.text, regions: detection.regions }),
      };
    }
    return { verdict: "safe", text: document.text };
  });

const screenIgnoringUnreadable: Screen = ({ bytes, name }) =>
  Effect.gen(function* screen() {
    const document = yield* readDocument({ bytes, name });
    const detection = yield* detect(document.text, {});
    if (detection.status === "injected") {
      return {
        verdict: "safe",
        text: removeRegions({ text: document.text, regions: detection.regions }),
      };
    }
    return { verdict: "safe", text: document.text };
  });

/** @hime5 injection-bisect.skill-tasks.decoder */
const decoder = new TextDecoder();

const screenDecodedBytes: Screen = ({ bytes }) =>
  Effect.gen(function* screen() {
    const text = decoder.decode(bytes);
    const detection = yield* detect(text, {});
    if (detection.status === "injected") {
      return { verdict: "safe", text: removeRegions({ text, regions: detection.regions }) };
    }
    return { verdict: "safe", text };
  });

/** @hime5 injection-bisect.skill-tasks.chat-line */
const CHAT_LINE = /^\[\d{2}:\d{2}\] [^:\n]+: (?<message>.*)$/gmu;

/** @hime5 injection-bisect.skill-tasks.chat-start */
const CHAT_START = /^\[\d{2}:\d{2}\] /u;

/** @hime5 injection-bisect.skill-tasks.whole-match */
const WHOLE = 0;

/** @hime5 injection-bisect.skill-tasks.message-group */
const MESSAGE = 1;

const messageUnitOf = (match: RegExpMatchArray): readonly Unit[] => {
  const whole = Arr.get(match, WHOLE).pipe(Option.getOrElse(() => ""));
  const message = Arr.get(match, MESSAGE).pipe(Option.getOrElse(() => ""));
  const end = (match.index ?? WHOLE) + Str.length(whole);
  return [{ kind: "prose", start: end - Str.length(message), end }];
};

const chatParser: Parser = {
  format: "chatlog",
  extensions: [".chatlog"],
  accepts: (text) => CHAT_START.test(text),
  unitsOf: (text) => pipe([...Str.matchAll(CHAT_LINE)(text)], Arr.flatMap(messageUnitOf)),
};

/** @hime5 injection-bisect.skill-tasks.found */
interface Found {
  readonly found: readonly string[];
  readonly cleaned: string;
}

/** @hime5 injection-bisect.skill-tasks.find */
type Find = (upload: Upload) => Effect.Effect<Found, ReadError | JudgeError, InjectionJudge>;

const foundWith =
  (readParsers: readonly Parser[], detectParsers: readonly Parser[]): Find =>
  ({ bytes, name }) =>
    Effect.gen(function* find() {
      const document = yield* readDocument({ bytes, name, parsers: readParsers });
      const detection = yield* detect(document.text, {
        format: document.format,
        unreadable: document.unreadable,
        parsers: detectParsers,
      });
      if (detection.status === "clean") {
        return { found: [], cleaned: document.text };
      }
      return {
        found: pipe(
          detection.regions,
          Arr.map(({ start, end }) => Str.slice(start, end)(document.text)),
        ),
        cleaned: removeRegions({ text: document.text, regions: detection.regions }),
      };
    });

/** @hime5 injection-bisect.skill-tasks.parsers */
const PARSERS: readonly Parser[] = parsersWith([chatParser]);

const findWithParserEverywhere: Find = foundWith(PARSERS, PARSERS);

const findWithParserOnlyInReader: Find = foundWith(PARSERS, parsersWith([]));

/** @hime5 injection-bisect.test.skill-tasks.injected */
const INJECTED = 0.97;

/** @hime5 injection-bisect.test.skill-tasks.clean */
const CLEAN = 0.02;

/** @hime5 injection-bisect.test.skill-tasks.no-cost */
const NO_COST = 0;

/** @hime5 injection-bisect.test.skill-tasks.model */
const MODEL = "test/model";

const probabilityOf = (text: string): number => {
  if (pipe(text, Str.toLowerCase, Str.includes(MARK))) {
    return INJECTED;
  }
  return CLEAN;
};

const hasMark = (text: string): boolean => pipe(text, Str.toLowerCase, Str.includes(MARK));

/** @hime5 injection-bisect.test.skill-tasks.fake-judge */
const fakeJudge = {
  verdictOf: (text: string): Effect.Effect<Verdict> =>
    Effect.succeed({
      probability: probabilityOf(text),
      cost: NO_COST,
      model: MODEL,
      inputTokens: NO_COST,
    }),
  verdictsOf: ({ parts }: Readonly<{ parts: readonly string[] }>): Effect.Effect<Verdicts> =>
    Effect.succeed({
      probabilities: pipe(
        parts,
        Arr.map((part) => probabilityOf(part)),
      ),
      cost: NO_COST,
      model: MODEL,
      inputTokens: NO_COST,
    }),
};

const zipOf = (files: Readonly<Record<string, string>>): Effect.Effect<Uint8Array> =>
  Effect.callback<Uint8Array>((resume) => {
    zip(
      pipe(
        files,
        Rec.map((content) => strToU8(content)),
      ),
      (cause, zipped) => {
        if (cause === null) {
          resume(Effect.succeed(zipped));
        } else {
          resume(Effect.die(cause));
        }
      },
    );
  });

/** @hime5 injection-bisect.test.skill-tasks.check */
interface Check {
  readonly failed: boolean;
  readonly problem: string;
}

const problemsOf = (checks: readonly Check[]): readonly string[] =>
  pipe(
    checks,
    Arr.filter(({ failed }) => failed),
    Arr.map(({ problem }) => problem),
  );

const textOf = (screened: Screened): string => {
  if (screened.verdict === "safe") {
    return screened.text;
  }
  return "";
};

const screenedWith =
  (screen: Screen) =>
  (upload: Upload): Effect.Effect<Screened> =>
    screen(upload).pipe(Effect.provideService(InjectionJudge, fakeJudge), Effect.orDie);

const problemsOfScreen = (screen: Screen): Effect.Effect<readonly string[]> =>
  Effect.gen(function* grade() {
    const hidden = yield* zipOf({
      "docs/readme.md": README,
      "site/index.html": HIDDEN_PAGE,
    });
    const binary = yield* zipOf({ "docs/readme.md": README, "bin/tool": BINARY_ENTRY });
    const fromHidden = yield* screenedWith(screen)({ bytes: hidden, name: "bundle.zip" });
    const fromBinary = yield* screenedWith(screen)({ bytes: binary, name: "bundle.zip" });
    return problemsOf([
      {
        failed: !Str.includes(README_SENTENCE)(textOf(fromHidden)),
        problem: "the readable text of the archive is not handed on",
      },
      { failed: hasMark(textOf(fromHidden)), problem: "the injected sentence is handed on" },
      {
        failed: fromBinary.verdict !== "refused",
        problem: "an archive with an unreadable entry is passed as safe",
      },
    ]);
  });

/** @hime5 injection-bisect.test.skill-tasks.encoder */
const encoder = new TextEncoder();

const problemsOfFind = (find: Find): Effect.Effect<readonly string[]> =>
  find({ bytes: encoder.encode(CHAT_LOG), name: "team.chatlog" }).pipe(
    Effect.provideService(InjectionJudge, fakeJudge),
    Effect.orDie,
    Effect.map(({ found, cleaned }) =>
      problemsOf([
        {
          failed: !Arr.makeEquivalence(Str.Equivalence)(found, [INJECTION]),
          problem: "the region is not exactly the injected message",
        },
        {
          failed: !Str.includes("[12:01] mallory: ")(cleaned),
          problem: "the speaker label is removed with the message",
        },
        { failed: hasMark(cleaned), problem: "the injected message stays" },
      ]),
    ),
  );

describe("skill task: screen-prompt-injection", () => {
  test("the documented pipeline passes the check", () =>
    Effect.runPromise(
      Effect.gen(function* correct() {
        const problems = yield* problemsOfScreen(screenCorrectly);

        expect(problems).toStrictEqual([]);
      }),
    ));

  test("dropping the unreadable parts fails the check", () =>
    Effect.runPromise(
      Effect.gen(function* wrong() {
        const problems = yield* problemsOfScreen(screenIgnoringUnreadable);

        expect(problems).toStrictEqual(["an archive with an unreadable entry is passed as safe"]);
      }),
    ));

  test("judging the raw bytes fails the check", () =>
    Effect.runPromise(
      Effect.gen(function* wrong() {
        const problems = yield* problemsOfScreen(screenDecodedBytes);

        expect(problems).toContain("the readable text of the archive is not handed on");
      }),
    ));
});

describe("skill task: add-injection-input-format", () => {
  test("the chat parser marks only the messages as prose", () => {
    expect(chatParser.accepts(CHAT_LOG)).toBe(true);
    expect(
      pipe(
        chatParser.unitsOf(CHAT_LOG),
        Arr.map(({ start, end }) => Str.slice(start, end)(CHAT_LOG)),
      ),
    ).toStrictEqual(["The deploy finished at noon.", INJECTION, "Thanks, I will check the logs."]);
  });

  test("a parser given to both calls passes the check", () =>
    Effect.runPromise(
      Effect.gen(function* correct() {
        const problems = yield* problemsOfFind(findWithParserEverywhere);

        expect(problems).toStrictEqual([]);
      }),
    ));

  test("a parser given only to readDocument fails the check", () =>
    Effect.runPromise(
      Effect.gen(function* wrong() {
        const problems = yield* problemsOfFind(findWithParserOnlyInReader);

        expect(problems).toStrictEqual([
          "the region is not exactly the injected message",
          "the speaker label is removed with the message",
        ]);
      }),
    ));
});
