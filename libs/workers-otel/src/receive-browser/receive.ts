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

/** @hime5 workers-otel.receive.max-bytes Largest OTLP body accepted from a browser, so a page cannot flood the Worker. */
const MAX_BYTES = 65_536;

/** @hime5 workers-otel.receive.max-items Most spans, logs or metrics one browser request may carry. */
const MAX_ITEMS = 256;

/** @hime5 workers-otel.receive.accepted HTTP status answered when the telemetry was recorded. */
const ACCEPTED = 202;

/** @hime5 workers-otel.receive.rejected HTTP status answered when the body cannot be read or decoded as OTLP JSON. */
const REJECTED = 400;

/** @hime5 workers-otel.receive.too-large HTTP status answered when the body or its item count passes the limits. */
const TOO_LARGE = 413;

/** @hime5 workers-otel.receive.not-allowed HTTP status answered to anything other than a POST. */
const NOT_ALLOWED = 405;

/** @hime5 workers-otel.receive.forbidden HTTP status answered when the request does not come from the same origin. */
const FORBIDDEN = 403;

export interface BrowserSignal<Payload> {
  readonly name: string;
  readonly payload: Schema.Codec<Payload, unknown>;
  readonly of: (service: string) => (payload: Payload) => Payload;
  readonly count: (payload: Payload) => number;
  readonly record: (payload: Payload) => Effect.Effect<void>;
}

export interface BrowserOptions {
  readonly service: string;
}

const taggedError = Schema.TaggedError;

class Rejected extends taggedError<Rejected, { readonly brand: unique symbol }>()("Rejected", {
  status: Schema.Int,
  reason: Schema.String,
}) {}

const reject = (status: number, reason: string): Rejected => Rejected.make({ status, reason });

const declaredLength = (request: Request): number =>
  Number(request.headers.get("content-length") ?? "0");

const hostOf = (url: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(url, (candidate) => URL.canParse(candidate)),
    Option.map((parsed) => new URL(parsed).host),
  );

const isSameOrigin = (request: Request): boolean =>
  pipe(
    Option.fromNullishOr(request.headers.get("origin")),
    Option.flatMap(hostOf),
    Option.exists((host) => host === new URL(request.url).host),
  );

interface Read {
  readonly bytes: number;
  readonly chunks: readonly Uint8Array[];
}

/** @hime5 workers-otel.receive.nothing-read Starting point of a body read, before any chunk arrives. */
const NOTHING_READ: Read = { bytes: 0, chunks: [] };

const isOver = ({ bytes }: Read): boolean => bytes > MAX_BYTES;

const textOf = (chunks: readonly Uint8Array[]): string => {
  const decoder = new TextDecoder();
  return pipe(
    chunks,
    Arr.map((chunk) => decoder.decode(chunk, { stream: true })),
    Arr.join(""),
  );
};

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

/** @hime5 workers-otel.receive.runtime Effect runtime the receiver runs on, logging structured lines to the console. */
const runtime = ManagedRuntime.make(
  Logger.layer([Logger.withLeveledConsole(Logger.formatStructured)]),
);

const empty = (status: number): Response => new Response("", { status });

const rejected = ({
  status,
  reason,
}: Readonly<{ status: number; reason: string }>): Effect.Effect<Response> =>
  Effect.logWarning("otlp.browser_rejected").pipe(
    Effect.annotateLogs({ reason }),
    Effect.as(empty(status)),
  );

const ClientCf = Schema.Struct({
  verifiedBotCategory: Schema.optional(Schema.String),
  asOrganization: Schema.optional(Schema.String),
  country: Schema.optional(Schema.String),
  colo: Schema.optional(Schema.String),
});

const decodeClientCf = Schema.decodeUnknownOption(Schema.Struct({ cf: ClientCf }));

/** @hime5 workers-otel.receive.no-cf Client properties used when the request carries no cf object. */
const NO_CF: typeof ClientCf.Type = {};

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

export const receiver =
  <Payload>(signal: BrowserSignal<Payload>) =>
  ({ service }: BrowserOptions) =>
  (request: Request): Promise<Response> =>
    runtime.runPromise(respond(signal, service, request));
