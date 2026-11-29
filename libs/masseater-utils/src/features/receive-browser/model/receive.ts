import {
  Array as Arr,
  Effect,
  Logger,
  ManagedRuntime,
  Option,
  Predicate,
  Schema,
  Stream,
  pipe,
} from "effect";

const MAX_BYTES = 65_536;
const MAX_ITEMS = 256;
const ACCEPTED = 202;
const REJECTED = 400;
const TOO_LARGE = 413;
const NOT_ALLOWED = 405;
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

const respond = <Payload>(
  signal: BrowserSignal<Payload>,
  service: string,
  request: Request,
): Effect.Effect<Response> =>
  receive(signal, service, request).pipe(
    Effect.flatMap(signal.record),
    Effect.as(empty(ACCEPTED)),
    Effect.catchTag("Rejected", rejected),
  );

export const receiver =
  <Payload>(signal: BrowserSignal<Payload>) =>
  ({ service }: BrowserOptions) =>
  (request: Request): Promise<Response> =>
    runtime.runPromise(respond(signal, service, request));
