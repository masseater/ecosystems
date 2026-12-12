import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import type { GatewayOptions } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Fiber, Option, Result, Tracer, pipe } from "effect";
import { boolean, constant, constantFrom, oneof, record } from "fast-check";
import { vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-workers-ai.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-workers-ai.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.workers-tracing-workers-ai.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-workers-ai.two */
const TWO = 2;

/** @hime5 workers-otel.test.workers-tracing-workers-ai.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-workers-ai.model */
const MODEL = "@cf/google/gemma-4-26b-a4b-it";

/** @hime5 workers-otel.test.workers-tracing-workers-ai.caller */
const CALLER = "digest.daily-summary";

/** @hime5 workers-otel.test.workers-tracing-workers-ai.all-backoff-ms */
const ALL_BACKOFF_MS = 60_000;

/** @hime5 workers-otel.test.workers-tracing-workers-ai.authority */
const AUTHORITY =
  "libs/workers-otel/src/workers-tracing-workers-ai.ts and masseater/masseater.dev#2310";

/** @hime5 workers-otel.test.workers-tracing-workers-ai.answer */
const ANSWER = {
  choices: [{ finish_reason: "stop" }],
  usage: { prompt_tokens: 30, completion_tokens: 12 },
};

/** @hime5 workers-otel.test.workers-tracing-workers-ai.cut-off */
const CUT_OFF = {
  choices: [{ finish_reason: "length" }],
  usage: { prompt_tokens: 30, completion_tokens: 120 },
};

/** @hime5 workers-otel.test.workers-tracing-workers-ai.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-workers-ai.outcome */
type Outcome = "ok" | "cut-off" | "busy-once" | "non-retryable";

/** @hime5 workers-otel.test.workers-tracing-workers-ai.plan */
interface AiPlan {
  readonly outcome: Outcome;
  readonly gateway: Option.Option<string>;
  readonly collectLog: Option.Option<boolean>;
}

/** @hime5 workers-otel.test.workers-tracing-workers-ai.gateway-arb */
const gatewayArb = oneof(
  constant(Option.none<string>()),
  constantFrom("digest", "primary").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.workers-tracing-workers-ai.collect-log-arb */
const collectLogArb = oneof(
  constant(Option.none<boolean>()),
  boolean().map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.workers-tracing-workers-ai.case-arb */
const caseArb = record({
  outcome: constantFrom<Outcome>("ok", "cut-off", "busy-once", "non-retryable"),
  gateway: gatewayArb,
  collectLog: collectLogArb,
});

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const expectedCalls = (outcome: Outcome): number => {
  if (outcome === "busy-once") {
    return TWO;
  }
  return ONE;
};

const expectedErrorType = (outcome: Outcome): string => {
  if (outcome === "non-retryable") {
    return "3036";
  }
  return "none";
};

const expectedFinishReason = (outcome: Outcome): string => {
  if (outcome === "cut-off") {
    return "length";
  }
  if (outcome === "non-retryable") {
    return "none";
  }
  return "stop";
};

const firstStringOf = (value: unknown): Option.Option<unknown> => {
  if (Arr.isArray(value)) {
    return Arr.head(value);
  }
  return Option.none();
};

const summarizeAi = (
  result: Result.Result<unknown, unknown>,
  receivedOptions: readonly GatewayOptions[],
  spans: readonly Tracer.NativeSpan[],
): Readonly<Record<string, unknown>> => {
  const firstGateway = Option.map(Arr.head(receivedOptions), (entry) => entry.gateway);
  const firstSpan = Arr.head(spans);
  const finishReason = pipe(
    firstSpan,
    Option.flatMap((span) =>
      Option.fromUndefinedOr(span.attributes.get("gen_ai.response.finish_reasons")),
    ),
    Option.flatMap(firstStringOf),
    Option.getOrElse(() => "none"),
  );
  return {
    succeeded: Result.isSuccess(result),
    calls: receivedOptions.length,
    gatewayId: pipe(
      firstGateway,
      Option.map((entry) => entry.id),
      Option.getOrElse(() => ""),
    ),
    caller: pipe(
      firstGateway,
      Option.map((entry) => entry.metadata["caller"]),
      Option.getOrElse(() => ""),
    ),
    collectLog: pipe(
      firstGateway,
      Option.flatMap((entry) => Option.fromUndefinedOr(entry.collectLog)),
      Option.getOrElse(() => "none"),
    ),
    hasCollectLogKey: Option.exists(firstGateway, (entry) => "collectLog" in entry),
    errorType: pipe(
      firstSpan,
      Option.flatMap((span) => Option.fromUndefinedOr(span.attributes.get("error.type"))),
      Option.getOrElse(() => "none"),
    ),
    finishReason,
  };
};

const makeCall = (
  outcome: Outcome,
  onOption: (options: GatewayOptions) => void,
): ((options: GatewayOptions) => Promise<typeof ANSWER>) => {
  let attempt = ZERO;
  return (options) => {
    onOption(options);
    attempt += ONE;
    if (outcome === "busy-once" && attempt === ONE) {
      return Promise.reject(new Error("3040: Capacity temporarily exceeded, please try again."));
    }
    if (outcome === "non-retryable") {
      return Promise.reject(new Error("3036: Daily free allocation exhausted"));
    }
    if (outcome === "cut-off") {
      return Promise.resolve(CUT_OFF);
    }
    return Promise.resolve(ANSWER);
  };
};

const runAiPlan = (plan: AiPlan): Effect.Effect<Readonly<Record<string, unknown>>> =>
  Effect.gen(function* execute() {
    const logSpy = vi.spyOn(console, "log").mockReturnValue();
    const warnSpy = vi.spyOn(console, "warn").mockReturnValue();
    const spans: Tracer.NativeSpan[] = [];
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);
        spans.push(span);
        return span;
      },
    });
    const receivedOptions: GatewayOptions[] = [];
    const call = makeCall(plan.outcome, (options) => {
      receivedOptions.push(options);
    });
    vi.useFakeTimers();
    return yield* Effect.ensuring(
      Effect.gen(function* advance() {
        const fiber = yield* runWorkersAi({
          operation: "chat",
          model: MODEL,
          caller: CALLER,
          ...Option.match(plan.gateway, {
            onNone: () => ({}),
            onSome: (gateway) => ({ gateway }),
          }),
          ...Option.match(plan.collectLog, {
            onNone: () => ({}),
            onSome: (collectLog) => ({ collectLog }),
          }),
          call,
        }).pipe(Effect.result, Effect.provideService(Tracer.Tracer, tracer), Effect.forkChild);
        yield* Effect.promise(() => vi.advanceTimersByTimeAsync(ALL_BACKOFF_MS));
        const result = yield* Fiber.join(fiber);
        return summarizeAi(result, receivedOptions, spans);
      }),
      Effect.sync(() => {
        vi.useRealTimers();
        logSpy.mockRestore();
        warnSpy.mockRestore();
      }),
    );
  });

oracleProperty({
  id: "workers-otel.workers-tracing-workers-ai.run-workers-ai",
  owns: ["src/workers-tracing-workers-ai.ts#runWorkersAi"],
  law: {
    statement:
      "runWorkersAi passes gateway id, caller metadata, and optional collectLog verbatim; retries 3040 errors inside one span; does not retry non-3040 errors; and records finish_reasons and token usage.",
    authority: AUTHORITY,
    limits: "Deterministic fake timers for exponential retry schedule.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ outcome, gateway, collectLog }) => ({
    succeeded: outcome !== "non-retryable",
    calls: expectedCalls(outcome),
    gatewayId: Option.getOrElse(gateway, () => "default"),
    caller: CALLER,
    collectLog: Option.getOrElse(collectLog, (): boolean | string => "none"),
    hasCollectLogKey: Option.isSome(collectLog),
    errorType: expectedErrorType(outcome),
    finishReason: expectedFinishReason(outcome),
  }),
  driver: (plan, observe) =>
    runAiPlan(plan).pipe(
      Effect.andThen((summary) =>
        Effect.sync(() => {
          observe("summary", summary);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "runWorkersAi behavior matches gateway and retry laws",
      expected,
    }),
});
