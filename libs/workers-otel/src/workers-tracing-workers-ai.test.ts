import { runWorkersAi } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import type { GatewayOptions } from "@r_masseater/workers-otel/workers-tracing/workers-ai";
import { Array, Effect, Fiber, Inspectable, Record, Result, String, Tracer, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/**
 * Chat model named in the calls and expected in the span name and attributes.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.model
 */
const MODEL = "@cf/google/gemma-4-26b-a4b-it";

/**
 * Embeddings model of the call that keeps running out of capacity.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.embed-model
 */
const EMBED_MODEL = "@cf/baai/bge-m3";

/**
 * Prompt name expected as an attribute and kept out of the cut-off warning text.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.prompt
 */
const PROMPT = "daily-summary";

/**
 * Caller passed to the gateway metadata of each call.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.caller
 */
const CALLER = "digest.daily-summary";

/**
 * AI Gateway id the gateway test routes its call through.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.gateway
 */
const GATEWAY = "digest";

/**
 * Shape of a trace id the gateway metadata must carry.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.trace-id
 */
const TRACE_ID = /^[\da-f]+$/u;

/**
 * Error message of the binding when Workers AI is out of capacity, which makes the call retry.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.busy
 */
const BUSY = "3040: Capacity temporarily exceeded, please try again.";

/**
 * Chat answer that finished normally, with its token usage.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.answer
 */
const ANSWER = {
  choices: [{ finish_reason: "stop" }],
  usage: { prompt_tokens: 30, completion_tokens: 12 },
};

/**
 * Chat answer stopped by the length limit, which must log a warning.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.cut-off
 */
const CUT_OFF = {
  choices: [{ finish_reason: "length" }],
  usage: { prompt_tokens: 30, completion_tokens: 120 },
};

/**
 * Fake time advanced so every retry backoff elapses.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.all-backoff-ms
 */
const ALL_BACKOFF_MS = 60_000;

/**
 * Count of log lines expected to mention the prompt.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.no-logs
 */
const NO_LOGS = 0;

/**
 * Calls made when an error that is not out of capacity ends the call at once.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.one-call
 */
const ONE_CALL = 1;

/**
 * Calls made when capacity returns on the third try.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.three-calls
 */
const THREE_CALLS = 3;

/**
 * Calls made when capacity never returns: the first try and every retry.
 * @hime5 workers-otel.test.workers-tracing-workers-ai.five-calls
 */
const FIVE_CALLS = 5;

/** Mocked Workers AI binding call that receives the gateway options. */
type Model = (options: GatewayOptions) => Promise<typeof ANSWER>;

/** Span as the tests compare it: its name, kind and attributes. */
interface Recorded {
  readonly name: string;
  readonly kind: Tracer.SpanKind;
  readonly attributes: Record.ReadonlyRecord<string, unknown>;
}

/**
 * Runs an effect with a recording tracer under fake timers that skip the backoffs, and gives its
 * result and spans.
 */
const traced = <Success, Failure>(
  effect: Effect.Effect<Success, Failure>,
): Effect.Effect<readonly [Result.Result<Success, Failure>, readonly Recorded[]]> =>
  Effect.gen(function* advance() {
    const spans: Tracer.NativeSpan[] = [];
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);
        spans.push(span);
        return span;
      },
    });
    vi.useFakeTimers();
    const fiber = yield* effect.pipe(
      Effect.result,
      Effect.provideService(Tracer.Tracer, tracer),
      Effect.forkChild,
    );
    yield* Effect.promise(() => vi.advanceTimersByTimeAsync(ALL_BACKOFF_MS));
    const result = yield* Fiber.join(fiber);
    vi.useRealTimers();
    return [
      result,
      pipe(
        spans,
        Array.map(({ name, kind, attributes }) => ({
          name,
          kind,
          attributes: Record.fromEntries(attributes),
        })),
      ),
    ] as const;
  });

/** Tells whether a log line is the chat inference exception event. */
const isException = String.includes("gen_ai.client.inference.exception");

/** Silences console logs and warnings and gives a reader of what was written. */
const logs = (): (() => readonly string[]) => {
  const log = vi.spyOn(console, "log").mockReturnValue();
  const warn = vi.spyOn(console, "warn").mockReturnValue();
  return () =>
    pipe(
      [...log.mock.calls, ...warn.mock.calls],
      Array.flatten,
      Array.map(Inspectable.toStringUnknown),
    );
};

test("an out-of-capacity error from the binding is retried inside one span", () =>
  Effect.gen(function* retried() {
    const logged = logs();
    const call = vi
      .fn<Model>()
      .mockRejectedValueOnce(new Error(BUSY))
      .mockRejectedValueOnce(new Error(BUSY))
      .mockResolvedValue(ANSWER);
    const [result, spans] = yield* traced(
      runWorkersAi({ operation: "chat", model: MODEL, caller: CALLER, prompt: PROMPT, call }),
    );

    expect([Result.isSuccess(result), call.mock.calls.length, spans]).toStrictEqual([
      true,
      THREE_CALLS,
      [
        {
          name: `chat ${MODEL}`,
          kind: "client",
          attributes: {
            "gen_ai.operation.name": "chat",
            "gen_ai.provider.name": "cloudflare.workers_ai",
            "gen_ai.request.model": MODEL,
            "gen_ai.prompt.name": PROMPT,
            "gen_ai.response.finish_reasons": ["stop"],
            "gen_ai.usage.input_tokens": 30,
            "gen_ai.usage.output_tokens": 12,
          },
        },
      ],
    ]);

    const exceptions = pipe(logged(), Array.filter(isException));

    expect(exceptions).toHaveLength(THREE_CALLS - ONE_CALL);
  }).pipe(Effect.runPromise));

test("an out-of-capacity error from the REST API is retried four times, then fails with error.type", () =>
  Effect.gen(function* exhausted() {
    logs();
    const busy = Object.assign(new Error("429"), { errors: [{ code: 3040 }] });
    const call = vi.fn<Model>().mockRejectedValue(busy);
    const [result, spans] = yield* traced(
      runWorkersAi({ operation: "embeddings", model: EMBED_MODEL, caller: CALLER, call }),
    );

    expect([
      Result.isFailure(result),
      call.mock.calls.length,
      pipe(
        spans,
        Array.map(({ name, attributes }) => [name, attributes["error.type"]]),
      ),
    ]).toStrictEqual([true, FIVE_CALLS, [[`embeddings ${EMBED_MODEL}`, "3040"]]]);
  }).pipe(Effect.runPromise));

test("any other error is not retried", () =>
  Effect.gen(function* notRetried() {
    logs();
    const call = vi
      .fn<Model>()
      .mockRejectedValue(new Error("3036: You have used up your daily free allocation"));
    const [result, spans] = yield* traced(
      runWorkersAi({ operation: "chat", model: MODEL, caller: CALLER, call }),
    );

    expect([
      Result.isFailure(result),
      call.mock.calls.length,
      pipe(
        spans,
        Array.map(({ attributes }) => attributes["error.type"]),
      ),
    ]).toStrictEqual([true, ONE_CALL, ["3036"]]);
  }).pipe(Effect.runPromise));

test("an answer that was cut off is logged with the attributes of its span", () =>
  Effect.gen(function* cutOff() {
    const logged = logs();
    yield* traced(
      runWorkersAi({
        operation: "chat",
        model: MODEL,
        caller: CALLER,
        call: vi.fn<Model>().mockResolvedValue(ANSWER),
      }),
    );
    const whole = logged().length;
    const [, spans] = yield* traced(
      runWorkersAi({
        operation: "chat",
        model: MODEL,
        caller: CALLER,
        prompt: PROMPT,
        call: vi.fn<Model>().mockResolvedValue(CUT_OFF),
      }),
    );
    const text = pipe(logged(), Array.join("\n"));

    expect([
      whole,
      pipe(
        spans,
        Array.map(({ attributes }) => [
          attributes["gen_ai.response.finish_reasons"],
          attributes["gen_ai.usage.output_tokens"],
        ]),
      ),
      pipe(text, String.includes("gen_ai.prompt.name")),
      pipe(text, String.includes(PROMPT)),
      pipe(text, String.includes("gen_ai.response.finish_reasons")),
      pipe(text, String.includes("gen_ai.usage.output_tokens")),
    ]).toStrictEqual([
      NO_LOGS,
      [[["length"], CUT_OFF.usage.completion_tokens]],
      true,
      true,
      true,
      true,
    ]);
  }).pipe(Effect.runPromise));

test("the model call gets the gateway and the caller and trace id as metadata", () =>
  Effect.gen(function* routed() {
    const call = vi.fn<Model>().mockResolvedValue(ANSWER);
    yield* traced(
      runWorkersAi({ operation: "chat", model: MODEL, caller: CALLER, gateway: GATEWAY, call }),
    );

    expect(
      pipe(
        call.mock.calls,
        Array.map(([{ gateway }]) => ({
          id: gateway.id,
          caller: gateway.metadata["caller"],
          traced: TRACE_ID.test(gateway.metadata["trace_id"] ?? ""),
        })),
      ),
    ).toStrictEqual([{ id: GATEWAY, caller: CALLER, traced: true }]);
  }).pipe(Effect.runPromise));
