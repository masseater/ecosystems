import { Array, Effect, Predicate, Schema, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

import worker from "./workers-tracing-trace-sink.ts";

/**
 * Bearer token the trace sink is configured to accept.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.token
 */
const TOKEN = "0123456789abcdef0123456789abcdef";

/**
 * Wrong token as long as the right one, so the comparison cannot reject it by length alone.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.same-length-token
 */
const SAME_LENGTH_TOKEN = "0123456789abcdef0123456789abcdeX";

/**
 * Address the test posts OTLP traces to.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.url-path
 */
const URL_PATH = "https://sink.example/v1/traces";

/**
 * Span count logged when the sink accepts a send carrying one span.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.one-span
 */
const ONE = 1;

/**
 * Span count logged when the sink refuses a send.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.no-spans
 */
const NONE = 0;

/** Encodes any value as JSON text for a request body. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * OTLP JSON body holding one span, sent to the sink in each test.
 * @hime5 workers-otel.test.workers-tracing-trace-sink.body
 */
const body = encodeJson({
  resourceSpans: [
    {
      scopeSpans: [
        {
          spans: [
            {
              traceId: "0af7651916cd43dd8448eb211c80319c",
              spanId: "b7ad6b7169203331",
              name: "GET /",
            },
          ],
        },
      ],
    },
  ],
}).pipe(Effect.orDie);

/** Tells whether a console call argument is the structured log of a received span. */
const isSpanLog = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.span";

/** Posts the trace body with the given headers to the sink and counts the spans it logged. */
const spansLoggedWith = (headers: Readonly<Record<string, string>>): Effect.Effect<number> =>
  Effect.gen(function* receiveOnce() {
    const text = yield* body;
    const info = vi.spyOn(console, "info").mockReturnValue();
    const log = vi.spyOn(console, "log").mockReturnValue();
    vi.spyOn(console, "warn").mockReturnValue();
    yield* Effect.promise(() =>
      worker.fetch(new Request(URL_PATH, { method: "POST", headers, body: text }), {
        TRACE_SINK_TOKEN: TOKEN,
      }),
    );
    const spans = pipe(
      [...info.mock.calls, ...log.mock.calls],
      Array.flatten,
      Array.filter(isSpanLog),
    );
    vi.restoreAllMocks();
    return spans.length;
  });

test("トークンが合う送信のスパンをログに出す", () =>
  Effect.gen(function* acceptsToken() {
    const logged = yield* spansLoggedWith({ authorization: `Bearer ${TOKEN}` });

    expect(logged).toBe(ONE);
  }).pipe(Effect.runPromise));

test("トークンが違う送信・短い送信・無い送信のスパンはログに出さない", () =>
  Effect.gen(function* rejectsOthers() {
    const logged = yield* Effect.forEach(
      [
        { authorization: `Bearer ${SAME_LENGTH_TOKEN}` },
        { authorization: "Bearer 0123" },
        { authorization: TOKEN },
        {},
      ],
      spansLoggedWith,
      { concurrency: 1 },
    );

    expect(logged).toStrictEqual([NONE, NONE, NONE, NONE]);
  }).pipe(Effect.runPromise));
