import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Logger, References, Stream, pipe } from "effect";
import { HttpEffect, HttpServerResponse } from "effect/http";

import type { WideEvent } from "./decision.ts";
import { withTailSampling } from "./index.ts";

/** @hime5 workers-otel.test.late-logs.always */
const ALWAYS = 1;

/** @hime5 workers-otel.test.late-logs.never */
const NEVER = 0;

/** @hime5 workers-otel.test.late-logs.checkpoint */
const CHECKPOINT = "logs";

/** @hime5 workers-otel.test.late-logs.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.test.late-logs.body */
const body = Stream.make("a").pipe(
  Stream.mapEffect((text) =>
    Effect.logInfo("late info").pipe(
      Effect.andThen(Effect.logError("late error")),
      Effect.as(encoder.encode(text)),
    ),
  ),
);

/** @hime5 workers-otel.test.late-logs.plan */
interface Plan {
  readonly kind: "effect" | "web";
  readonly tailSampleRate: number;
}

/** @hime5 workers-otel.test.late-logs.seen */
interface Seen {
  readonly event: readonly (readonly string[])[];
  readonly outside: readonly string[];
}

/** @hime5 workers-otel.test.late-logs.cases */
const CASES: readonly Readonly<{ plan: Plan; seen: Seen }>[] = [
  {
    plan: { kind: "effect", tailSampleRate: ALWAYS },
    seen: { event: [["early", "late info", "late error"]], outside: [] },
  },
  {
    plan: { kind: "effect", tailSampleRate: NEVER },
    seen: { event: [["early", "late info", "late error"]], outside: [] },
  },
  {
    plan: { kind: "web", tailSampleRate: ALWAYS },
    seen: { event: [["early"]], outside: ["late info", "late error"] },
  },
  {
    plan: { kind: "web", tailSampleRate: NEVER },
    seen: { event: [], outside: ["late error"] },
  },
];

const answerOf = (kind: Plan["kind"]): Effect.Effect<HttpServerResponse.HttpServerResponse> =>
  Effect.gen(function* answer() {
    yield* Effect.logInfo("early");
    if (kind === "effect") {
      return HttpServerResponse.stream(body);
    }
    const readable = yield* Stream.toReadableStreamEffect(body);
    return HttpServerResponse.raw(readable);
  });

const textOf = (message: unknown): string =>
  pipe(message, Arr.ensure, Arr.map(String), Arr.join(" "));

const seenIn = ({ kind, tailSampleRate }: Plan): Effect.Effect<Seen> => {
  const events: WideEvent[] = [];
  const outside: string[] = [];
  const outer = Logger.make(({ message }) => {
    outside.push(textOf(message));
  });
  const handler = pipe(
    answerOf(kind),
    withTailSampling({
      service: "svc",
      tailSampleRate,
      onFlush: (event) => {
        events.push(event);
      },
    }),
    Effect.provideService(References.CurrentLoggers, new Set([outer])),
    HttpEffect.toWebHandler,
  );
  return Effect.promise(() => handler(new Request("http://localhost/"))).pipe(
    Effect.flatMap((answer) => Effect.promise(() => answer.text())),
    Effect.map(() => ({
      event: pipe(
        events,
        Arr.map(({ logs }) =>
          pipe(
            logs,
            Arr.map(({ message }) => message),
          ),
        ),
      ),
      outside,
    })),
  );
};

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "workers-otel.tail-sampling.late-logs",
  owns: [
    "src/tail-sampling/after-flush.ts#passOnAfterFlush",
    "src/tail-sampling/effect.ts#withTailSampling",
  ],
  law: {
    statement:
      "A line logged while the body is sent is in the event when the body is an Effect stream, and otherwise goes to the loggers outside: every line of a request whose event was written, only errors of the others.",
    authority: "skills/trace-workers-requests/references/wide-events.md",
    limits: "HttpEffect.toWebHandler in Node, a body of one element.",
  },
  histories: { enumerated: CASES },
  model: ({ seen }) => seen,
  driver: ({ plan }, observe) =>
    seenIn(plan).pipe(
      Effect.map((seen) => {
        observe(CHECKPOINT, seen);
        return seen;
      }),
      Effect.asVoid,
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "no line is lost", valuesIn(observations), [expected]) ?? pass,
});
