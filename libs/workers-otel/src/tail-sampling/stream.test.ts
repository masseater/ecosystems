import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Verdict } from "@tanstack/oracles";
import {
  Array as Arr,
  Cause,
  Effect,
  Option,
  Queue,
  Schema,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { HttpBody, HttpServerResponse } from "effect/http";

import type { WideEvent } from "./decision.ts";
import { withTailSampling } from "./index.ts";

/** @hime5 workers-otel.test.stream.one */
const ONE = 1;

/** @hime5 workers-otel.test.stream.authority */
const AUTHORITY = "masseater/masseater.dev#2385 4 Worker 側の失敗を必ず残す";

/** @hime5 workers-otel.test.stream.respond-ms */
const RESPOND_MS = 5;

/** @hime5 workers-otel.test.stream.stream-ms */
const STREAM_MS = 2000;

/** @hime5 workers-otel.test.stream.slow-threshold-ms */
const SLOW_THRESHOLD_MS = 1000;

/** @hime5 workers-otel.test.stream.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.stream.taken */
const TAKEN = 2;

const taggedError = Schema.TaggedError;

class Broken extends taggedError<Broken, { readonly brand: unique symbol }>()("Broken", {
  reason: Schema.String,
}) {}

/** @hime5 workers-otel.test.stream.shape */
type Shape = "defect-after-element" | "slow-without-error" | "cut-by-client";

/** @hime5 workers-otel.test.stream.plan */
interface Plan {
  readonly shape: Shape;
  readonly marked: boolean;
}

/** @hime5 workers-otel.test.stream.plans */
const PLANS: readonly Plan[] = [
  { shape: "defect-after-element", marked: false },
  { shape: "defect-after-element", marked: true },
  { shape: "slow-without-error", marked: false },
  { shape: "slow-without-error", marked: true },
  { shape: "cut-by-client", marked: false },
  { shape: "cut-by-client", marked: true },
];

/** @hime5 workers-otel.test.stream.summary */
interface Summary {
  readonly flushedBeforeEnd: number;
  readonly flushed: number;
  readonly hasError: boolean;
  readonly stacktrace: boolean;
  readonly durationMs: number | "none";
  readonly streamMs: number | "none";
}

/** @hime5 workers-otel.test.stream.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.test.stream.clock */
interface Clock {
  readonly now: () => number;
  readonly advance: (ms: number) => void;
}

const makeClock = (): Clock => {
  let time = 0;
  return {
    now: () => time,
    advance: (ms): void => {
      time += ms;
    },
  };
};

/** @hime5 workers-otel.test.stream.element */
const element = encoder.encode("{}\n");

/** @hime5 workers-otel.test.stream.died-log */
const diedLog = Effect.logError(
  "plover server implementation died",
  Cause.die(Broken.make({ reason: "stream" })),
);

/** @hime5 workers-otel.test.stream.defect-after-element */
const defectAfterElement = Effect.gen(function* defect() {
  const queue = yield* Queue.unbounded<Uint8Array, Cause.Done>();
  yield* Queue.offer(queue, element).pipe(
    Effect.andThen(Effect.yieldNow),
    Effect.andThen(diedLog),
    Effect.andThen(Queue.end(queue)),
    Effect.forkDetach,
  );
  return HttpServerResponse.stream(Stream.fromQueue(queue));
});

const slowStream = (clock: Clock): HttpServerResponse.HttpServerResponse => {
  const advance = Effect.sync(() => {
    clock.advance(STREAM_MS);
  });
  return HttpServerResponse.stream(Stream.make(element).pipe(Stream.tap(() => advance)));
};

const endlessStream = (): HttpServerResponse.HttpServerResponse =>
  HttpServerResponse.stream(Stream.make(element).pipe(Stream.forever));

/** @hime5 workers-otel.test.stream.responders */
const RESPONDERS: Readonly<
  Record<Shape, (clock: Clock) => Effect.Effect<HttpServerResponse.HttpServerResponse>>
> = {
  "defect-after-element": () => defectAfterElement,
  "slow-without-error": (clock) => Effect.succeed(slowStream(clock)),
  "cut-by-client": () => Effect.succeed(endlessStream()),
};

const respondWith = (
  shape: Shape,
  clock: Clock,
): Effect.Effect<HttpServerResponse.HttpServerResponse> =>
  Effect.sync(() => {
    clock.advance(RESPOND_MS);
  }).pipe(Effect.andThen(() => RESPONDERS[shape](clock)));

const consume = (response: HttpServerResponse.HttpServerResponse): Effect.Effect<void> => {
  const { body } = response;
  if (body instanceof HttpBody.Stream) {
    return body.stream.pipe(Stream.take(TAKEN), Stream.runDrain, Effect.ignore);
  }
  return Effect.void;
};

/** @hime5 workers-otel.test.stream.unflushed */
const UNFLUSHED: Summary = {
  flushedBeforeEnd: ZERO,
  flushed: ZERO,
  hasError: false,
  stacktrace: false,
  durationMs: "none",
  streamMs: "none",
};

/** @hime5 workers-otel.test.stream.stream-ms-of */
const STREAM_MS_OF: Readonly<Record<Shape, number>> = {
  "defect-after-element": ZERO,
  "slow-without-error": STREAM_MS,
  "cut-by-client": ZERO,
};

const expectedOf = ({ shape, marked }: Plan): Summary => {
  const defect = shape === "defect-after-element";
  if (!defect && !marked) {
    return UNFLUSHED;
  }
  return {
    flushedBeforeEnd: ZERO,
    flushed: ONE,
    hasError: defect,
    stacktrace: defect,
    durationMs: RESPOND_MS,
    streamMs: STREAM_MS_OF[shape],
  };
};

const hasStacktrace = (event: WideEvent): boolean =>
  pipe(
    event.logs,
    Arr.some((entry) => Str.isNonEmpty(entry["exception.stacktrace"] ?? "")),
  );

const summaryOf = (events: readonly WideEvent[], flushedBeforeEnd: number): Summary =>
  pipe(
    Arr.head(events),
    Option.match({
      onNone: (): Summary => ({ ...UNFLUSHED, flushedBeforeEnd }),
      onSome: (event): Summary => ({
        flushedBeforeEnd,
        flushed: events.length,
        hasError: event.hasError,
        stacktrace: hasStacktrace(event),
        durationMs: event.durationMs,
        streamMs: event.streamMs ?? "none",
      }),
    }),
  );

const check = (observed: unknown, expected: Summary): Verdict =>
  differs(
    "summary",
    "a streamed response is flushed once when its body ends, with the time to respond and the time of the stream apart",
    observed,
    expected,
  ) ?? pass;

oracleProperty({
  id: "workers-otel.tail-sampling.stream",
  owns: ["src/tail-sampling/effect.ts#withTailSampling"],
  law: {
    statement:
      "When the response body is a Stream, withTailSampling flushes when the stream ends or is cut, not when the response is returned; a defect logged after the first element makes hasError true with its stack; durationMs is the time to the response and streamMs the time the stream lasted, which never triggers a flush on its own.",
    authority: AUTHORITY,
    limits:
      "Deterministic clock, tailSampleRate 0, the defect is logged by a fiber forked from the request like RpcServer handlers.",
  },
  histories: { enumerated: PLANS },
  model: (plan) => expectedOf(plan),
  driver: ({ shape, marked }, observe) => {
    const events: WideEvent[] = [];
    const clock = makeClock();
    return respondWith(shape, clock).pipe(
      withTailSampling({
        service: "svc",
        tailSampleRate: ZERO,
        slowThresholdMs: SLOW_THRESHOLD_MS,
        verifyMarker: marked,
        sampleRoll: () => ONE,
        now: clock.now,
        onFlush: (event) => {
          events.push(event);
        },
      }),
      Effect.flatMap((response) => {
        const flushedBeforeEnd = events.length;
        return consume(response).pipe(
          Effect.andThen(
            Effect.sync(() => {
              observe("summary", summaryOf(events, flushedBeforeEnd));
            }),
          ),
        );
      }),
      Effect.scoped,
      Effect.runPromise,
    );
  },
  check: (_plan, observations, expected) =>
    check(
      pipe(
        observations,
        Arr.findFirst((entry) => entry.checkpoint === "summary"),
        Option.map(({ value }) => value),
        Option.getOrNull,
      ),
      expected,
    ),
});
