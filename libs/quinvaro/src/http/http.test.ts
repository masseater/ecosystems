import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Number as Num, Option, String as Str } from "effect";
import { HttpClientRequest, HttpClientResponse } from "effect/http";
import { array, constantFrom, oneof, record, string } from "fast-check";

import { bearerToken, isServing, okOr, sseData } from "./http.ts";

/** @hime5 quinvaro.test.http.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.http.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.http.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.http.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.http.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.http.url */
const URL_TEXT = "https://service.test/health";

/** @hime5 quinvaro.test.http.reply-timeout */
const REPLY_TIMEOUT = "1 second";

/** @hime5 quinvaro.test.http.start */
const START = 0;

/** @hime5 quinvaro.test.http.bearer */
const BEARER = "Bearer ";

/** @hime5 quinvaro.test.http.data-prefix */
const DATA_PREFIX = "data:";

/** @hime5 quinvaro.test.http.ok-first */
const OK_FIRST = 200;

/** @hime5 quinvaro.test.http.ok-last */
const OK_LAST = 299;

/** @hime5 quinvaro.test.http.redirect */
const REDIRECT = 300;

/** @hime5 quinvaro.test.http.not-found */
const NOT_FOUND = 404;

/** @hime5 quinvaro.test.http.unavailable */
const UNAVAILABLE = 503;

/** @hime5 quinvaro.test.http.statuses */
const STATUSES: readonly number[] = [OK_FIRST, OK_LAST, REDIRECT, NOT_FOUND, UNAVAILABLE];

/** @hime5 quinvaro.test.http.headers */
const HEADERS: readonly string[] = [
  "Bearer abc",
  "Bearer  x ",
  "bearer abc",
  "Basic abc",
  "Bearerabc",
];

/** @hime5 quinvaro.test.http.lines */
const LINES: readonly string[] = [
  "data: {}",
  "data:x",
  "event: message",
  "",
  " data: y",
  "data:  z  ",
];

/** @hime5 quinvaro.test.http.outcome */
interface Outcome {
  readonly passed: boolean;
  readonly status: number;
  readonly body: string;
}

const isOk = (status: number): boolean =>
  Num.between(status, { minimum: OK_FIRST, maximum: OK_LAST });

const okSpec = (status: number, body: string): Outcome => {
  if (isOk(status)) {
    return { passed: true, status, body: "" };
  }
  return { passed: false, status, body };
};

const responseTo =
  (status: number, body: string) =>
  (request: HttpClientRequest.HttpClientRequest): HttpClientResponse.HttpClientResponse =>
    HttpClientResponse.fromWeb(request, new Response(body, { status }));

/** @hime5 quinvaro.test.http.request */
const REQUEST = HttpClientRequest.get(URL_TEXT);

const responseFor = (status: number, body: string): HttpClientResponse.HttpClientResponse =>
  responseTo(status, body)(REQUEST);

const matched = Effect.match({
  onSuccess: (response: HttpClientResponse.HttpClientResponse): Outcome => ({
    passed: true,
    status: response.status,
    body: "",
  }),
  onFailure: ({ failed, text }: { readonly failed: number; readonly text: string }): Outcome => ({
    passed: false,
    status: failed,
    body: text,
  }),
});

const replyWith = (status: number): Effect.Effect<{ readonly status: number }> =>
  Effect.succeed({ status });

const bearerSpec = (header: string | false): readonly string[] => {
  if (header === false) {
    return [];
  }
  const sent = Str.trim(header);
  if (Str.toLowerCase(Str.slice(START, BEARER.length)(sent)) === Str.toLowerCase(BEARER)) {
    return [Str.trimStart(Str.slice(BEARER.length)(sent))];
  }
  return [];
};

const requestWith = (header: string | false): Request => {
  if (header === false) {
    return new Request(URL_TEXT);
  }
  return new Request(URL_TEXT, { headers: { authorization: header } });
};

const sseSpec = (lines: readonly string[]): readonly string[] => {
  const data: string[] = [];
  for (const line of lines) {
    if (Str.startsWith(DATA_PREFIX)(line)) {
      data.push(Str.trim(Str.slice(DATA_PREFIX.length)(line)));
    }
  }
  return data;
};

oracleProperty({
  id: "quinvaro.ok-or",
  owns: ["src/http/http.ts#okOr"],
  law: {
    statement:
      "okOr passes a response with a 2xx status and fails any other with toError of its status and its body text.",
    authority: AUTHORITY,
    limits: "Evaluated on statuses at and around the 2xx range with short bodies.",
  },
  histories: {
    arbitrary: record({ status: constantFrom(...STATUSES), body: string({ maxLength: 8 }) }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => okSpec(plan.status, plan.body),
  driver: (plan, observe) =>
    okOr((failed: number, text: string) => ({ failed, text }))(
      responseFor(plan.status, plan.body),
    ).pipe(
      matched,

      Effect.andThen((value) =>
        Effect.sync(() => {
          observe(RESULT_CHECKPOINT, value);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "okOr checks status", observedResult(observations), expected) ??
    pass,
});

oracleProperty({
  id: "quinvaro.is-serving",
  owns: ["src/http/http.ts#isServing"],
  law: {
    statement:
      "isServing is true when the probe answers with a 2xx status before the timeout and false when it answers with any other status.",
    authority: AUTHORITY,
    limits: "Evaluated with a probe that answers each status at once, without polling.",
  },
  histories: {
    arbitrary: constantFrom(...STATUSES),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => isOk(plan),
  driver: (plan, observe) =>
    isServing(replyWith(plan), { timeout: REPLY_TIMEOUT }).pipe(
      Effect.andThen((value) =>
        Effect.sync(() => {
          observe(RESULT_CHECKPOINT, value);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "isServing answers", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.bearer-token",
  owns: ["src/http/http.ts#bearerToken"],
  law: {
    statement:
      "bearerToken gives what follows Bearer, written in any case, and the spaces after it in the authorization header as Request stores it, and nothing for any other scheme or a missing header.",
    authority: AUTHORITY,
    limits: "Evaluated on a fixed list of header values and a missing header.",
  },
  histories: {
    arbitrary: oneof(constantFrom(...HEADERS), constantFrom(false as const)),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => bearerSpec(plan),
  driver: (plan, observe) => {
    const token = bearerToken(requestWith(plan));
    observe(RESULT_CHECKPOINT, Option.toArray(token));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "bearerToken reads Bearer",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.sse-data",
  owns: ["src/http/http.ts#sseData"],
  law: {
    statement:
      "sseData returns, in order, the trimmed text after data: of every line that starts with data:.",
    authority: AUTHORITY,
    limits: "Evaluated on up to 6 lines from a fixed list of event stream lines.",
  },
  histories: {
    arbitrary: array(constantFrom(...LINES), { maxLength: 6 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => sseSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, sseData(Arr.join(plan, "\n")));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "sseData reads data lines",
      observedResult(observations),
      expected,
    ) ?? pass,
});
