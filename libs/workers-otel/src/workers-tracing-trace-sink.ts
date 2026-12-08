import { Effect, Logger, ManagedRuntime, Schema } from "effect";
import { Mac } from "effect/crypto";

import { TraceRequest, UnreadableBody, bodyOf, logTraceRequest } from "#/span/index.ts";

type TraceSinkEnv = Readonly<{ TRACE_SINK_TOKEN: string }>;

/** @hime5 workers-otel.workers-tracing-trace-sink.runtime Runtime that logs to the console in structured form. */
const runtime = ManagedRuntime.make(
  Logger.layer([Logger.withLeveledConsole(Logger.formatStructured)]),
);

/** @hime5 workers-otel.workers-tracing-trace-sink.encoder Turns text into bytes for hashing. */
const encoder = new TextEncoder();

const digestOf = (text: string): Effect.Effect<Uint8Array> =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", encoder.encode(text))).pipe(
    Effect.map((digest) => new Uint8Array(digest)),
  );

const isAuthorized = Effect.fn("otlp.authorized")(function* isAuthorized(
  request: Request,
  env: TraceSinkEnv,
) {
  const given = yield* digestOf(request.headers.get("authorization") ?? "");
  const expected = yield* digestOf(`Bearer ${env.TRACE_SINK_TOKEN}`);
  return Mac.timingSafeEqual(given, expected);
});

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

/** @hime5 workers-otel.workers-tracing-trace-sink.worker Worker entry that receives OTLP traces and logs them. */
const worker = {
  fetch: (request: Request, env: Readonly<{ TRACE_SINK_TOKEN: string }>): Promise<Response> =>
    runtime.runPromise(receive(request, env)),
};

export default worker;
