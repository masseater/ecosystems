import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";
import { Array, Effect, MutableRef, Option, Predicate, Schema, String, pipe } from "effect";
import { expect, test, vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.service Service name the browser span receiver accepts and that well-formed test payloads claim. */
const SERVICE = "mosaic-web";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.url-path Endpoint URL every test request is posted to. */
const URL_PATH = "https://masseater.dev/mosaic/otlp/v1/traces";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.accepted Status the receiver answers when it takes a payload. */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.rejected Status expected for a body that is not valid OTLP JSON. */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.too-large Status expected when the body or its span count goes past the limit. */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.not-allowed Status expected for a request that is not a POST. */
const NOT_ALLOWED = 405;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.forbidden Status expected for a post from another origin or with no Origin header. */
const FORBIDDEN = 403;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.chunk Byte size of each piece the streamed body produces. */
const CHUNK = 16_384;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.chunks How many pieces the streamed body could produce in total, far past the size limit. */
const CHUNKS = 64;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.read-at-most Bound on pieces the receiver may pull before it stops reading an oversized body without Content-Length. */
const READ_AT_MOST = 8;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.wide Count of multibyte characters in a span name that fits in characters but passes the limit in bytes. */
const WIDE = 30_000;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.space Byte value of an ASCII space used to fill the streamed pieces. */
const SPACE = 32;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.many Number of spans in a payload that goes past the allowed span count. */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.large Length of a body that passes the byte limit. */
const LARGE = 70_000;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.one Number of span logs expected when one accepted span arrives. */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.none Number of span logs expected when nothing is logged, also the starting count of pulled pieces. */
const NONE = 0;

const receive = browserSpans({ service: SERVICE });

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.workers-tracing-browser-spans.origin Site origin the receiver trusts, sent on every well-formed post. */
const ORIGIN = "https://masseater.dev";

const postFrom = (headers: Readonly<Record<string, string>>, body: string): Request =>
  new Request(URL_PATH, { method: "POST", headers, body });

const post = (body: string): Request => postFrom({ origin: ORIGIN }, body);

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

const span = (name: string): Readonly<Record<string, unknown>> => ({
  traceId: "0af7651916cd43dd8448eb211c80319c",
  spanId: "b7ad6b7169203331",
  name,
  startTimeUnixNano: "1",
  endTimeUnixNano: "2",
  attributes: [{ key: "mosaic.gpu.live_devices", value: { intValue: "0" } }],
});

const tracesText = (service: string, names: readonly string[]): Effect.Effect<string> =>
  encodeJson({
    resourceSpans: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: service } }] },
        scopeSpans: [{ scope: { name: "mosaic" }, spans: pipe(names, Array.map(span)) }],
      },
    ],
  }).pipe(Effect.orDie);

const traces = (service: string, names: readonly string[]): Effect.Effect<Request> =>
  tracesText(service, names).pipe(Effect.map(post));

const isSpanLog = (line: unknown): boolean =>
  Predicate.hasProperty(line, "message") && line.message === "otlp.span";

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
