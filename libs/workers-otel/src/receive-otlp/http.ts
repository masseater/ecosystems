import type { Message } from "@bufbuild/protobuf";
import { serveWeb } from "@r_masseater/node-repo/local-server/serve";
import type { Scope } from "effect";
import { Array, Effect, Option, String, pipe } from "effect";

import type { Endpoint, Store } from "./protocol.ts";
import {
  ENDPOINTS,
  LOOPBACK,
  MalformedExport,
  emptyResponse,
  fromOtlpJson,
  fromProtobuf,
  gunzipWhen,
} from "./protocol.ts";

/** @hime5 workers-otel.http.any-free-port */
const ANY_FREE_PORT = 0;

/** @hime5 workers-otel.http.ok */
const HTTP_OK = 200;

/** @hime5 workers-otel.http.bad-request */
const HTTP_BAD_REQUEST = 400;

/** @hime5 workers-otel.http.not-found */
const HTTP_NOT_FOUND = 404;

/** @hime5 workers-otel.http.service-unavailable */
const HTTP_SERVICE_UNAVAILABLE = 503;

/** @hime5 workers-otel.http.json-content-type */
const JSON_CONTENT_TYPE = "application/json";

/** @hime5 workers-otel.http.protobuf-content-type */
const PROTOBUF_CONTENT_TYPE = "application/x-protobuf";

/** @hime5 workers-otel.http.encoding */
interface Encoding {
  readonly decode: (
    endpoint: Endpoint,
  ) => (body: Uint8Array) => Effect.Effect<Message, MalformedExport>;
  readonly respond: (endpoint: Endpoint) => Response;
}

/** @hime5 workers-otel.http.json-encoding */
const JSON_ENCODING: Encoding = {
  decode: fromOtlpJson,
  respond: () =>
    new Response("{}", {
      status: HTTP_OK,
      headers: { "content-type": JSON_CONTENT_TYPE },
    }),
};

/** @hime5 workers-otel.http.protobuf-encoding */
const PROTOBUF_ENCODING: Encoding = {
  decode: fromProtobuf,
  respond: (endpoint) =>
    new Response(new Uint8Array(emptyResponse(endpoint)), {
      status: HTTP_OK,
      headers: { "content-type": PROTOBUF_CONTENT_TYPE },
    }),
};

const headerStartsWith =
  (request: Request, name: string) =>
  (expected: string): boolean =>
    pipe(
      Option.fromNullishOr(request.headers.get(name)),
      Option.exists(String.startsWith(expected)),
    );

const encodingOf = (request: Request): Encoding =>
  Option.match(
    Option.liftPredicate(JSON_ENCODING, () =>
      headerStartsWith(request, "content-type")(JSON_CONTENT_TYPE),
    ),
    { onSome: (json) => json, onNone: () => PROTOBUF_ENCODING },
  );

const readBytes = (request: Request): Effect.Effect<Uint8Array, MalformedExport> =>
  Effect.tryPromise({
    try: () => request.arrayBuffer(),
    catch: (cause) => MalformedExport.make({ message: globalThis.String(cause) }),
  }).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const receive =
  (store: Store, request: Request) =>
  (endpoint: Endpoint): Effect.Effect<Response> =>
    Effect.gen(function* receiveExport() {
      const encoding = encodingOf(request);
      const raw = yield* readBytes(request);
      const body = yield* gunzipWhen(headerStartsWith(request, "content-encoding")("gzip"))(raw);
      const decoded = yield* encoding.decode(endpoint)(body);
      yield* store(endpoint)(decoded);
      return encoding.respond(endpoint);
    }).pipe(
      Effect.catchTags({
        MalformedExport: (malformed) =>
          Effect.succeed(new Response(malformed.message, { status: HTTP_BAD_REQUEST })),
        ForwardFailed: (unforwarded) =>
          Effect.succeed(new Response(unforwarded.message, { status: HTTP_SERVICE_UNAVAILABLE })),
      }),
    );

const pathOf = (request: Request): string => new URL(request.url).pathname;

const exportRequest = (store: Store, request: Request): Effect.Effect<Response> =>
  Option.match(
    Array.findFirst(ENDPOINTS, ({ httpPath }) => httpPath === pathOf(request)),
    {
      onNone: () => Effect.succeed(new Response("", { status: HTTP_NOT_FOUND })),
      onSome: receive(store, request),
    },
  );

export const serveHttp = (store: Store): Effect.Effect<string, never, Scope.Scope> =>
  serveWeb({
    handler: (request) => Effect.runPromise(exportRequest(store, request)),
    port: ANY_FREE_PORT,
    host: LOOPBACK,
  }).pipe(Effect.map((url) => url.origin));
