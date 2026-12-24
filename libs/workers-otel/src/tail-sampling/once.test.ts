import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Option, Schema, Stream, String as Str, pipe } from "effect";
import { HttpEffect, HttpServerResponse } from "effect/http";

import type { TailSampleLogEntry, WideEvent } from "./decision.ts";
import { createTailSampleBuffer, withTailSampling } from "./index.ts";

/** @hime5 workers-otel.test.once.always */
const ALWAYS = 1;

/** @hime5 workers-otel.test.once.site */
const SITE = "http://localhost/";

/** @hime5 workers-otel.test.once.checkpoint */
const CHECKPOINT = "events";

/** @hime5 workers-otel.test.once.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.test.once.streamed */
const streamed = HttpServerResponse.stream(Stream.make(encoder.encode("a")));

/** @hime5 workers-otel.test.once.requests */
interface Requests {
  readonly status: number;
  readonly methods: readonly string[];
}

/** @hime5 workers-otel.test.once.histories */
const REQUESTS: readonly Requests[] = [
  { status: 200, methods: ["GET"] },
  { status: 200, methods: ["HEAD"] },
  { status: 304, methods: ["GET"] },
  { status: 200, methods: ["GET", "GET", "HEAD", "GET"] },
];

const eventsOf = ({ status, methods }: Requests): Effect.Effect<number> => {
  const events: WideEvent[] = [];
  const handler = pipe(
    streamed,
    HttpServerResponse.setStatus(status),
    Effect.succeed,
    withTailSampling({
      service: "svc",
      tailSampleRate: ALWAYS,
      onFlush: (event) => {
        events.push(event);
      },
    }),
    HttpEffect.toWebHandler,
  );
  const ask = (method: string): Effect.Effect<string> =>
    Effect.promise(() => handler(new Request(SITE, { method }))).pipe(
      Effect.flatMap((answer) => Effect.promise(() => answer.text())),
    );
  return Effect.forEach(methods, ask, { concurrency: 1 }).pipe(
    Effect.andThen(Effect.sync(() => events.length)),
  );
};

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "workers-otel.tail-sampling.one-event-for-each-request",
  owns: ["src/tail-sampling/effect.ts#withTailSampling"],
  law: {
    statement:
      "Every request whose response has a Stream body writes one event, also when the body is not sent (HEAD, 304) and when the requests share one response value.",
    authority: "skills/trace-workers-requests/references/wide-events.md",
    limits: "HttpEffect.toWebHandler in Node, requests one after another.",
  },
  histories: { enumerated: REQUESTS },
  model: ({ methods }) => methods.length,
  driver: (requests, observe) =>
    eventsOf(requests).pipe(
      Effect.map((count) => {
        observe(CHECKPOINT, count);
        return count;
      }),
      Effect.asVoid,
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "one event for each request", valuesIn(observations), [expected]) ?? pass,
});

/** @hime5 workers-otel.test.once.limit-bytes */
const LIMIT_BYTES = 1000;

/** @hime5 workers-otel.test.once.entries */
const ENTRIES = 100;

/** @hime5 workers-otel.test.once.none */
const NONE = 0;

/** @hime5 workers-otel.test.once.encode-json */
const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

const entryAt = (level: string): TailSampleLogEntry => ({ level, message: "あ", timestampMs: 0 });

const utf8Bytes = (text: string): number => encoder.encode(text).byteLength;

const bytesOf = (value: unknown): number =>
  pipe(encodeJson(value), Option.match({ onNone: () => NONE, onSome: utf8Bytes }));

/** @hime5 workers-otel.test.once.error-limit-bytes */
const ERROR_LIMIT_BYTES = 1200;

const fittingErrors = (errors: number): number => {
  const size = bytesOf(entryAt("Error"));
  return Math.min(errors, Math.floor(ERROR_LIMIT_BYTES / size));
};

const fittingEntries = (errors: number): number => {
  const free = LIMIT_BYTES - errors * bytesOf(entryAt("Error"));
  const size = bytesOf(entryAt("Info"));
  return Math.max(NONE, Math.floor(free / size));
};

oracleProperty({
  id: "workers-otel.tail-sampling.buffer-bytes",
  owns: ["src/tail-sampling/buffer.ts#createTailSampleBuffer"],
  law: {
    statement:
      "The buffer keeps errors up to a fifth above the limit, and as many other entries as fit in the UTF-8 bytes that the errors leave of the limit.",
    authority: "Cloudflare cuts a log line at 256 KB, which would lose the end of the event.",
    limits: "Errors recorded before the other entries, one size of entry.",
  },
  histories: { enumerated: [NONE, ALWAYS, ENTRIES] },
  model: (errors) => {
    const kept = fittingErrors(errors);
    const others = fittingEntries(kept);
    return { errors: kept, others, dropped: errors - kept + ENTRIES - others };
  },
  driver: (errors, observe) => {
    const buffer = createTailSampleBuffer(LIMIT_BYTES);
    const entries = [
      ...Arr.makeBy(errors, () => entryAt("Error")).slice(NONE, errors),
      ...Arr.makeBy(ENTRIES, () => entryAt("Info")),
    ];
    for (const entry of entries) {
      buffer.recordLog(entry);
    }
    const countOf = (level: string): number =>
      pipe(
        buffer.logs(),
        Arr.filter((entry) => entry.level === level),
        Arr.length,
      );
    observe(CHECKPOINT, {
      errors: countOf("Error"),
      others: countOf("Info"),
      dropped: buffer.droppedLogs(),
    });
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "errors first, then what fits", valuesIn(observations), [expected]) ?? pass,
});

/** @hime5 workers-otel.test.once.long-length */
const LONG_LENGTH = 3000;

/** @hime5 workers-otel.test.once.short-length */
const SHORT_LENGTH = 1000;

oracleProperty({
  id: "workers-otel.tail-sampling.long-error",
  owns: ["src/tail-sampling/buffer.ts#createTailSampleBuffer"],
  law: {
    statement: "An error too long for the buffer is kept with its text cut and is not counted.",
    authority: "skills/trace-workers-requests/references/wide-events.md",
    limits: "One error whose message alone is longer than the limit.",
  },
  histories: { enumerated: ["Error", "Fatal"] },
  model: () => ({ lengths: [SHORT_LENGTH], dropped: NONE }),
  driver: (level, observe) => {
    const buffer = createTailSampleBuffer(LIMIT_BYTES);
    buffer.recordLog({ ...entryAt(level), message: Str.repeat("x", LONG_LENGTH) });
    observe(CHECKPOINT, {
      lengths: pipe(
        buffer.logs(),
        Arr.map(({ message }) => message.length),
      ),
      dropped: buffer.droppedLogs(),
    });
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "the error is still there", valuesIn(observations), [expected]) ?? pass,
});
