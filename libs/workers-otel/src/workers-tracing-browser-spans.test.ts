import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";
import { Array, Effect, MutableRef, Option, Predicate, Schema, String, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/**
 * Service name the browser span receiver accepts and that well-formed test payloads claim.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.service
 */
const SERVICE = "mosaic-web";

/**
 * Endpoint URL every test request is posted to.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.url-path
 */
const URL_PATH = "https://masseater.dev/mosaic/otlp/v1/traces";

/**
 * Status the receiver answers when it takes a payload.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.accepted
 */
const ACCEPTED = 202;

/**
 * Status expected for a body that is not valid OTLP JSON.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.rejected
 */
const REJECTED = 400;

/**
 * Status expected when the body or its span count goes past the limit.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.too-large
 */
const TOO_LARGE = 413;

/**
 * Status expected for a request that is not a POST.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.not-allowed
 */
const NOT_ALLOWED = 405;

/**
 * Status expected for a post from another origin or with no Origin header.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.forbidden
 */
const FORBIDDEN = 403;

/**
 * Byte size of each piece the streamed body produces.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.chunk
 */
const CHUNK = 16_384;

/**
 * How many pieces the streamed body could produce in total, far past the size limit.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.chunks
 */
const CHUNKS = 64;

/**
 * Bound on pieces the receiver may pull before it stops reading an oversized body without
 * Content-Length.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.read-at-most
 */
const READ_AT_MOST = 8;

/**
 * Count of multibyte characters in a span name that fits in characters but passes the limit in
 * bytes.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.wide
 */
const WIDE = 30_000;

/**
 * Byte value of an ASCII space used to fill the streamed pieces.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.space
 */
const SPACE = 32;

/**
 * Number of spans in a payload that goes past the allowed span count.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.many
 */
const MANY = 300;

/**
 * Length of a body that passes the byte limit.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.large
 */
const LARGE = 70_000;

/**
 * Number of span logs expected when one accepted span arrives.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.one
 */
const ONE = 1;

/**
 * Number of span logs expected when nothing is logged, also the starting count of pulled pieces.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.none
 */
const NONE = 0;

/** Request handler under test, built for the accepted service. */
const receive = browserSpans({ service: SERVICE });

/** Encodes an OTLP payload into JSON text for a request body. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * Site origin the receiver trusts, sent on every well-formed post.
 * @hime5 workers-otel.test.workers-tracing-browser-spans.origin
 */
const ORIGIN = "https://masseater.dev";

/** Makes a POST to the endpoint with chosen headers and body. */
const postFrom = (headers: Readonly<Record<string, string>>, body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers, body });

/** Makes a POST from the trusted origin with a given body. */
const post = (body: string): Request => postFrom({ origin: ORIGIN }, body);

/**
 * Makes a POST from the trusted origin whose body is pulled piece by piece without a
 * Content-Length.
 */
const streamed = (produce: () => Option.Option<Uint8Array>): Request => {
  const init: RequestInit & Readonly<{ duplex: "half" }> = {
    method: "POST",
    headers: { origin: ORIGIN },
    body: new ReadableStream<Uint8Array>({
      pull: (controller): void => {
        Option.match(produce(), {
          onNone: () => {
            controller.close();
          },
          onSome: (chunk) => {
            controller.enqueue(chunk);
          },
        });
      },
    }),
    duplex: "half",
  };
  return new Request(URL_PATH, init);
};

/** A fixed OTLP span with a given name and one GPU attribute. */
const span = (name: string): Readonly<Record<string, unknown>> => ({
  traceId: "0af7651916cd43dd8448eb211c80319c",
  spanId: "b7ad6b7169203331",
  name,
  startTimeUnixNano: "1",
  endTimeUnixNano: "2",
  attributes: [{ key: "mosaic.gpu.live_devices", value: { intValue: "0" } }],
});

/** OTLP traces JSON for one resource of a given service holding spans of the given names. */
const tracesText = (service: string, names: readonly string[]): Effect.Effect<string> =>
  encodeJson({
    resourceSpans: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: service } }] },
        scopeSpans: [{ scope: { name: "mosaic" }, spans: pipe(names, Array.map(span)) }],
      },
    ],
  }).pipe(Effect.orDie);

/** A trusted POST carrying OTLP traces of a service and span names. */
const traces = (service: string, names: readonly string[]): Effect.Effect<Request> =>
  tracesText(service, names).pipe(Effect.map(post));

/** Recognizes a console line the receiver wrote for one span. */
const isSpanLog = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.span";

/**
 * Sends a request to the receiver with console silenced and returns its status with the number of
 * spans it logged.
 */
const received = (request: Request): Effect.Effect<readonly [number, number]> =>
  Effect.gen(function* receiveOnce() {
    const info = vi.spyOn(console, "info").mockReturnValue();
    const log = vi.spyOn(console, "log").mockReturnValue();
    vi.spyOn(console, "warn").mockReturnValue();
    const { status } = yield* Effect.promise(() => receive(request));
    const spans = pipe(
      [...info.mock.calls, ...log.mock.calls],
      Array.flatten,
      Array.filter(isSpanLog),
    );
    vi.restoreAllMocks();
    return [status, spans.length] as const;
  });

test("ブラウザーの OTLP の JSON を受け、スパンを 1 つずつログに出す", () =>
  Effect.gen(function* acceptsSpans() {
    const result = yield* Effect.flatMap(traces(SERVICE, ["mosaic.page.hide"]), received);

    expect(result).toStrictEqual([ACCEPTED, ONE]);
  }).pipe(Effect.runPromise));

test("ほかのサービスを名乗るスパンはログに出さない", () =>
  Effect.gen(function* dropsOthers() {
    const result = yield* Effect.flatMap(traces("someone-else", ["x"]), received);

    expect(result).toStrictEqual([ACCEPTED, NONE]);
  }).pipe(Effect.runPromise));

test("OTLP でない本文・大きすぎる本文・多すぎるスパン・POST 以外を断る", () =>
  Effect.gen(function* rejects() {
    const many = yield* traces(
      SERVICE,
      Array.makeBy(MANY, () => "mosaic.gpu.device"),
    );
    const results = yield* Effect.forEach(
      [post("{"), post(String.repeat(LARGE)("x")), many, new Request(URL_PATH)],
      received,
      { concurrency: 1 },
    );

    expect(results).toStrictEqual([
      [REJECTED, NONE],
      [TOO_LARGE, NONE],
      [TOO_LARGE, NONE],
      [NOT_ALLOWED, NONE],
    ]);
  }).pipe(Effect.runPromise));

test("別のオリジンからの送信と、Origin の無い送信を断る", () =>
  Effect.gen(function* rejectsOtherOrigins() {
    const text = yield* tracesText(SERVICE, ["mosaic.page.hide"]);
    const results = yield* Effect.forEach(
      [
        postFrom({ origin: "https://attacker.example" }, text),
        postFrom({ origin: "null" }, text),
        postFrom({}, text),
      ],
      received,
      { concurrency: 1 },
    );

    expect(results).toStrictEqual([
      [FORBIDDEN, NONE],
      [FORBIDDEN, NONE],
      [FORBIDDEN, NONE],
    ]);
  }).pipe(Effect.runPromise));

test("Content-Length の無い大きな本文は、上限を超えたところで読むのをやめて断る", () =>
  Effect.gen(function* stopsReading() {
    const pulled = MutableRef.make(NONE);
    const request = streamed(() =>
      Option.liftPredicate(
        new Uint8Array(CHUNK).fill(SPACE),
        () => MutableRef.incrementAndGet(pulled) <= CHUNKS,
      ),
    );
    const result = yield* received(request);

    expect(result).toStrictEqual([TOO_LARGE, NONE]);
    expect(MutableRef.get(pulled)).toBeLessThan(READ_AT_MOST);
  }).pipe(Effect.runPromise));

test("上限は文字数ではなくバイト数で数える", () =>
  Effect.gen(function* countsBytes() {
    const request = yield* traces(SERVICE, [String.repeat(WIDE)("あ")]);
    const result = yield* received(request);

    expect(result).toStrictEqual([TOO_LARGE, NONE]);
  }).pipe(Effect.runPromise));
