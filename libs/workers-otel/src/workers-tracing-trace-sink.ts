import { Effect, Logger, ManagedRuntime, Schema } from "effect";
import { Mac } from "effect/crypto";

import { TraceRequest, UnreadableBody, bodyOf, logTraceRequest } from "#/span/index.ts";

/** Bindings of the trace sink Worker: the token senders must present. */
type TraceSinkEnv = Readonly<{ TRACE_SINK_TOKEN: string }>;

/**
 * Runtime that logs to the console in structured form.
 * @hime5 workers-otel.workers-tracing-trace-sink.runtime
 */
const runtime = ManagedRuntime.make(
  Logger.layer([Logger.withLeveledConsole(Logger.formatStructured)]),
);

/**
 * Turns text into bytes for hashing.
 * @hime5 workers-otel.workers-tracing-trace-sink.encoder
 */
const encoder = new TextEncoder();

/** SHA-256 digest of a text, so tokens compare in constant time at a fixed length. */
const digestOf = (text: string): Effect.Effect<Uint8Array> =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", encoder.encode(text))).pipe(
    Effect.map((digest) => new Uint8Array(digest)),
  );

/**
 * Tells whether a request carries the configured bearer token, comparing digests in constant time.
 */
const isAuthorized = Effect.fn("otlp.authorized")(function* isAuthorized(
  request: Request,
  env: TraceSinkEnv,
) {
  const given = yield* digestOf(request.headers.get("authorization") ?? "");
  const expected = yield* digestOf(`Bearer ${env.TRACE_SINK_TOKEN}`);
  return Mac.timingSafeEqual(given, expected);
});

/**
 * Accepts an authorized OTLP trace request and logs its spans, answering 400 when it cannot be
 * read.
 */
const receive = (request: Request, env: TraceSinkEnv): Effect.Effect<Response> =>
  Effect.gen(function* receiveTraces() {
    const authorized = yield* isAuthorized(request, env);
    if (!authorized) {
      yield* Effect.logWarning("otlp.unauthorized");
      return Response.json({});
    }
    const body = yield* Effect.tryPromise({
      try: () => bodyOf(request),
      catch: (cause) => UnreadableBody.make({ message: String(cause) }),
    });
    const traces = yield* Schema.decodeUnknownEffect(TraceRequest)(body);
    yield* logTraceRequest(traces);
    return Response.json({});
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logError("otlp.rejected", cause).pipe(
        Effect.annotateLogs({ contentEncoding: request.headers.get("content-encoding") }),
        Effect.as(new Response("", { status: 400 })),
      ),
    ),
  );

/**
 * Worker entry that receives OTLP traces and logs them.
 * @hime5 workers-otel.workers-tracing-trace-sink.worker
 */
const worker = {
  fetch: (request: Request, env: Readonly<{ TRACE_SINK_TOKEN: string }>): Promise<Response> =>
    runtime.runPromise(receive(request, env)),
};

export default worker;
