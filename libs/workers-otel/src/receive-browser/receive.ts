import {
  Array as Arr,
  Effect,
  Logger,
  ManagedRuntime,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  Stream,
  pipe,
} from "effect";

/**
 * Largest OTLP body accepted from a browser, so a page cannot flood the Worker.
 * @hime5 workers-otel.receive.max-bytes
 */
const MAX_BYTES = 65_536;

/**
 * Most spans, logs or metrics one browser request may carry.
 * @hime5 workers-otel.receive.max-items
 */
const MAX_ITEMS = 256;

/**
 * HTTP status answered when the telemetry was recorded.
 * @hime5 workers-otel.receive.accepted
 */
const ACCEPTED = 202;

/**
 * HTTP status answered when the body cannot be read or decoded as OTLP JSON.
 * @hime5 workers-otel.receive.rejected
 */
const REJECTED = 400;

/**
 * HTTP status answered when the body or its item count passes the limits.
 * @hime5 workers-otel.receive.too-large
 */
const TOO_LARGE = 413;

/**
 * HTTP status answered to anything other than a POST.
 * @hime5 workers-otel.receive.not-allowed
 */
const NOT_ALLOWED = 405;

/**
 * HTTP status answered when the request does not come from the same origin.
 * @hime5 workers-otel.receive.forbidden
 */
const FORBIDDEN = 403;

/** Kind of OTLP telemetry a browser sends, with how to decode, attribute, count and record it. */
export interface BrowserSignal<Payload> {
  readonly name: string;
  readonly payload: Schema.Codec<Payload, unknown>;
  readonly of: (service: string) => (payload: Payload) => Payload;
  readonly count: (payload: Payload) => number;
  readonly record: (payload: Payload) => Effect.Effect<void>;
}

/**
 * Settings of an endpoint that receives browser telemetry, naming the service it is reported under.
 */
export interface BrowserOptions {
  readonly service: string;
}

/** Schema constructor for the error classes of the receiver. */
const taggedError = Schema.TaggedError;

class Rejected extends taggedError<Rejected, { readonly brand: unique symbol }>()("Rejected", {
  status: Schema.Int,
  reason: Schema.String,
}) {}

/**
 * Makes the failure that turns into an empty response with the given status and a logged reason.
 */
const reject = (status: number, reason: string): Rejected => Rejected.make({ status, reason });

/** Body size the client claims in its content-length header, zero when absent. */
const declaredLength = (request: Request): number =>
  Number(request.headers.get("content-length") ?? "0");

/** Host part of a URL, when the text parses as one. */
const hostOf = (url: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(url, (candidate) => URL.canParse(candidate)),
    Option.map((parsed) => new URL(parsed).host),
  );

/** Tells whether the Origin header names the host the request was sent to. */
const isSameOrigin = (request: Request): boolean =>
  pipe(
    Option.fromNullishOr(request.headers.get("origin")),
    Option.flatMap(hostOf),
    Option.exists((host) => host === new URL(request.url).host),
  );

/** Bytes and chunks of a body read so far. */
interface Read {
  readonly bytes: number;
  readonly chunks: readonly Uint8Array[];
}

/**
 * Starting point of a body read, before any chunk arrives.
 * @hime5 workers-otel.receive.nothing-read
 */
const NOTHING_READ: Read = { bytes: 0, chunks: [] };

/** Tells whether a body read has passed the size limit. */
const isOver = ({ bytes }: Read): boolean => bytes > MAX_BYTES;

/** Decodes the collected chunks of a body as UTF-8 text. */
const textOf = (chunks: readonly Uint8Array[]): string => {
  const decoder = new TextDecoder();
  return pipe(
    chunks,
    Arr.map((chunk) => decoder.decode(chunk, { stream: true })),
    Arr.join(""),
  );
};

/** Streams a body and stops with a rejection once it passes the size limit. */
const bodyWithin = (evaluate: () => ReadableStream<unknown>): Effect.Effect<string, Rejected> =>
  Stream.fromReadableStream({
    evaluate,
    onError: () => reject(REJECTED, "unreadable body"),
  }).pipe(
    Stream.filter(Predicate.isUint8Array),
    Stream.scan(
      () => NOTHING_READ,
      ({ bytes, chunks }, chunk): Read => ({
        bytes: bytes + chunk.byteLength,
        chunks: [...chunks, chunk],
      }),
    ),
    Stream.takeUntil(isOver),
    Stream.runLast,
    Effect.map(Option.getOrElse(() => NOTHING_READ)),
    Effect.filterOrFail(
      (read) => !isOver(read),
      () => reject(TOO_LARGE, "body too large"),
    ),
    Effect.map(({ chunks }) => textOf(chunks)),
  );

/** Reads a request body as text, rejecting it early when its declared length is too large. */
const textWithin = (request: Request): Effect.Effect<string, Rejected> =>
  Effect.gen(function* readWithin() {
    if (declaredLength(request) > MAX_BYTES) {
      return yield* reject(TOO_LARGE, "declared body too large");
    }
    return yield* Option.match(Option.fromNullishOr(request.body), {
      onNone: () => Effect.succeed(""),
      onSome: (body) => bodyWithin(() => body),
    });
  });

/**
 * Checks method, origin, size and shape of a browser request and returns the payload attributed to
 * the service.
 */
const receive = <Payload>(
  signal: BrowserSignal<Payload>,
  service: string,
  request: Request,
): Effect.Effect<Payload, Rejected> =>
  Effect.gen(function* receiveFromBrowser() {
    if (request.method !== "POST") {
      return yield* reject(NOT_ALLOWED, "method not allowed");
    }
    if (!isSameOrigin(request)) {
      return yield* reject(FORBIDDEN, "not a same-origin request");
    }
    const text = yield* textWithin(request);
    const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(signal.payload))(text).pipe(
      Effect.mapError(() => reject(REJECTED, `not an OTLP JSON ${signal.name} request`)),
    );
    const kept = signal.of(service)(decoded);
    if (signal.count(kept) > MAX_ITEMS) {
      return yield* reject(TOO_LARGE, `too many ${signal.name}`);
    }
    return kept;
  });

/**
 * Effect runtime the receiver runs on, logging structured lines to the console.
 * @hime5 workers-otel.receive.runtime
 */
const runtime = ManagedRuntime.make(
  Logger.layer([Logger.withLeveledConsole(Logger.formatStructured)]),
);

/** Bodiless response carrying only a status. */
const empty = (status: number): Response => new Response("", { status });

/** Logs why a browser request was turned away and answers with its status. */
const rejected = ({
  status,
  reason,
}: Readonly<{ status: number; reason: string }>): Effect.Effect<Response> =>
  Effect.logWarning("otlp.browser_rejected").pipe(
    Effect.annotateLogs({ reason }),
    Effect.as(empty(status)),
  );

/** Cloudflare request properties that describe the client, read to annotate logs. */
const ClientCf = Schema.Struct({
  verifiedBotCategory: Schema.optional(Schema.String),
  asOrganization: Schema.optional(Schema.String),
  country: Schema.optional(Schema.String),
  colo: Schema.optional(Schema.String),
});

/** Reads the client properties from the cf object Cloudflare attaches to a request. */
const decodeClientCf = Schema.decodeUnknownOption(Schema.Struct({ cf: ClientCf }));

/**
 * Client properties used when the request carries no cf object.
 * @hime5 workers-otel.receive.no-cf
 */
const NO_CF: typeof ClientCf.Type = {};

/** Log annotations describing the client, from its user agent and Cloudflare properties. */
const clientOf = (request: Request): Readonly<Record<string, string>> => {
  const cf = pipe(
    decodeClientCf(request),
    Option.map((decoded) => decoded.cf),
    Option.getOrElse(() => NO_CF),
  );
  return pipe(
    {
      "user_agent.original": request.headers.get("user-agent"),
      "cloudflare.verified_bot_category": cf.verifiedBotCategory,
      "cloudflare.as_organization": cf.asOrganization,
      "client.geo.country_iso_code": cf.country,
      "cloudflare.colo": cf.colo,
    },
    Rec.filter(Predicate.isString),
  );
};

/** Receives and records browser telemetry and turns the outcome into an HTTP response. */
const respond = <Payload>(
  signal: BrowserSignal<Payload>,
  service: string,
  request: Request,
): Effect.Effect<Response> =>
  receive(signal, service, request).pipe(
    Effect.flatMap(signal.record),
    Effect.as(empty(ACCEPTED)),
    Effect.catchTag("Rejected", rejected),
    Effect.annotateLogs(clientOf(request)),
  );

/**
 * Builds a fetch handler that accepts one kind of OTLP JSON telemetry from same-origin browsers.
 */
export const receiver =
  <Payload>(signal: BrowserSignal<Payload>) =>
  ({ service }: BrowserOptions) =>
  (request: Request): Promise<Response> =>
    runtime.runPromise(respond(signal, service, request));
