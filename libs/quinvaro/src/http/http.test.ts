import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import {
  Array as Arr,
  Clock,
  Duration,
  Effect,
  Fiber,
  Number as Num,
  Option,
  Ref,
  String as Str,
} from "effect";
import { HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { array, constantFrom, oneof, record, string } from "fast-check";

import { bearerToken, isServing, okOr, sseData } from "./http.ts";
import type { ServingOptions } from "./http.ts";

/** @hime5 quinvaro.test.http.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.http.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.http.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.http.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.http.helper-authority */
const HELPER_AUTHORITY = "libs/quinvaro/skills/reuse-portable-helpers/SKILL.md";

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

/** @hime5 quinvaro.test.http.first-attempt */
const FIRST_ATTEMPT = 1;

/** @hime5 quinvaro.test.http.expected-attempts */
const EXPECTED_ATTEMPTS = 2;

/** @hime5 quinvaro.test.http.poll-millis */
const POLL_MILLIS = 10;

/** @hime5 quinvaro.test.http.timeout-millis */
const TIMEOUT_MILLIS = 1000;

/** @hime5 quinvaro.test.http.no-status */
const NO_STATUS = 0;

/** @hime5 quinvaro.test.http.no-poll */
const NO_POLL = 0;

/** @hime5 quinvaro.test.http.bearer */
const BEARER = "Bearer ";

/** @hime5 quinvaro.test.http.data-prefix */
const DATA_PREFIX = "data:";

/** @hime5 quinvaro.test.http.lf */
const LF = "\n";

/** @hime5 quinvaro.test.http.crlf */
const CRLF = "\r\n";

/** @hime5 quinvaro.test.http.cr */
const CR = "\r";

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

/** @hime5 quinvaro.test.http.lines-arb */
const LINES_ARB = array(constantFrom(...LINES), { maxLength: 6 });

/** @hime5 quinvaro.test.http.outcome */
interface Outcome {
  readonly passed: boolean;
  readonly status: number;
  readonly body: string;
}

/** @hime5 quinvaro.test.http.serving-plan */
interface ServingPlan {
  readonly firstStatus: number;
  readonly secondStatus: number;
  readonly pollMillis: number;
  readonly timeoutMillis: number;
  readonly fails: boolean;
}

/** @hime5 quinvaro.test.http.serving-reading */
interface ServingReading {
  readonly served: boolean;
  readonly attempts: number;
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

const servingSpec = (plan: ServingPlan): ServingReading => {
  if (plan.fails || plan.firstStatus === NO_STATUS) {
    return { served: false, attempts: FIRST_ATTEMPT };
  }
  if (isOk(plan.firstStatus)) {
    return { served: true, attempts: FIRST_ATTEMPT };
  }
  const retried =
    plan.pollMillis > NO_POLL &&
    plan.pollMillis < plan.timeoutMillis &&
    plan.secondStatus !== NO_STATUS &&
    isOk(plan.secondStatus);
  if (retried) {
    return { served: true, attempts: EXPECTED_ATTEMPTS };
  }
  return { served: false, attempts: FIRST_ATTEMPT };
};

const statusFor = (plan: ServingPlan, attempt: number): number => {
  if (attempt === FIRST_ATTEMPT) {
    return plan.firstStatus;
  }
  return plan.secondStatus;
};

const countedProbe = (
  plan: ServingPlan,
  attempts: Ref.Ref<number>,
): Effect.Effect<{ readonly status: number }, string> =>
  Ref.updateAndGet(attempts, Num.increment).pipe(
    Effect.flatMap((attempt): Effect.Effect<{ readonly status: number }, string> => {
      if (plan.fails) {
        return Effect.fail("down");
      }
      const status = statusFor(plan, attempt);
      if (status === NO_STATUS) {
        return Effect.never;
      }
      return Effect.succeed({ status });
    }),
  );

const servingOptionsOf = (plan: ServingPlan): ServingOptions => {
  const timeout = Duration.millis(plan.timeoutMillis);
  if (plan.pollMillis > NO_POLL) {
    return { timeout, poll: Duration.millis(plan.pollMillis) };
  }
  return { timeout };
};

const servingAdvanceOf = (plan: ServingPlan): number => {
  if (plan.pollMillis > NO_POLL) {
    return plan.pollMillis;
  }
  return plan.timeoutMillis;
};

const readsServing = (
  plan: ServingPlan,
  observe: (checkpoint: string, value: unknown) => void,
): Promise<void> =>
  Effect.scoped(
    Effect.gen(function* readsServingPlan() {
      const clock = yield* TestClock.make();
      const attempts = yield* Ref.make(START);
      const polled = yield* isServing(countedProbe(plan, attempts), servingOptionsOf(plan)).pipe(
        Effect.provideService(Clock.Clock, clock),
        Effect.forkChild,
      );
      yield* clock.adjust(Duration.millis(servingAdvanceOf(plan)));
      const served = yield* Fiber.join(polled);
      const count = yield* Ref.get(attempts);
      observe(RESULT_CHECKPOINT, { served, attempts: count });
    }),
  ).pipe(Effect.runPromise);

oracleProperty({
  id: "quinvaro.is-serving-retry",
  owns: ["src/http/http.ts#isServing"],
  law: {
    statement:
      "isServing with poll retries the probe at the poll interval until it answers with a 2xx status or the timeout elapses, returning true for a 2xx answer before the timeout and false for a timeout or a failed probe.",
    authority: HELPER_AUTHORITY,
    limits:
      "Evaluated on fixed cases of a 503 then 200 probe at a 10ms poll with a 1 second timeout, a probe that never answers, and a failing probe, with time controlled by TestClock.",
  },
  histories: {
    enumerated: [
      {
        firstStatus: UNAVAILABLE,
        secondStatus: OK_FIRST,
        pollMillis: POLL_MILLIS,
        timeoutMillis: TIMEOUT_MILLIS,
        fails: false,
      },
      {
        firstStatus: NO_STATUS,
        secondStatus: NO_STATUS,
        pollMillis: NO_POLL,
        timeoutMillis: TIMEOUT_MILLIS,
        fails: false,
      },
      {
        firstStatus: NO_STATUS,
        secondStatus: NO_STATUS,
        pollMillis: NO_POLL,
        timeoutMillis: TIMEOUT_MILLIS,
        fails: true,
      },
    ],
  },
  model: (plan) => servingSpec(plan),
  driver: (plan, observe) => readsServing(plan, observe),
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "isServing retries and times out",
      observedResult(observations),
      expected,
    ) ?? pass,
});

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
    arbitrary: record({
      lines: LINES_ARB,
      separator: constantFrom(LF, CRLF, CR),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
    fixed: [
      {
        name: "CR line endings",
        history: { lines: ["data: {}", "data:x"], separator: CR },
      },
      {
        name: "CRLF line endings with an empty line",
        history: { lines: ["data: {}", "", "data:x"], separator: CRLF },
      },
    ],
  },
  model: ({ lines }) => sseSpec(lines),
  driver: ({ lines, separator }, observe) => {
    observe(RESULT_CHECKPOINT, sseData(Arr.join(lines, separator)));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "sseData reads data lines",
      observedResult(observations),
      expected,
    ) ?? pass,
});
