import type { Message } from "@bufbuild/protobuf";
import { layerTest } from "@effect/platform-node/NodeHttpServer";
import type { Scope } from "effect";
import { Array, Context, Effect, Layer, Option, String, pipe } from "effect";
import type { HttpServerError } from "effect/http";
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";

import type { Endpoint, MalformedExport, Store } from "./protocol.ts";
import {
  ENDPOINTS,
  emptyResponse,
  fromOtlpJson,
  fromProtobuf,
  gunzipWhen,
  originOf,
} from "./protocol.ts";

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
  readonly respond: (endpoint: Endpoint) => HttpServerResponse.HttpServerResponse;
}

/** @hime5 workers-otel.http.json-encoding */
const JSON_ENCODING: Encoding = {
  decode: fromOtlpJson,
  respond: () => HttpServerResponse.text("{}", { contentType: JSON_CONTENT_TYPE }),
};

/** @hime5 workers-otel.http.protobuf-encoding */
const PROTOBUF_ENCODING: Encoding = {
  decode: fromProtobuf,
  respond: (endpoint) =>
    HttpServerResponse.uint8Array(emptyResponse(endpoint), { contentType: PROTOBUF_CONTENT_TYPE }),
};

const headerStartsWith =
  (request: HttpServerRequest.HttpServerRequest, name: string) =>
  (expected: string): boolean =>
    pipe(Option.fromNullishOr(request.headers[name]), Option.exists(String.startsWith(expected)));

const encodingOf = (request: HttpServerRequest.HttpServerRequest): Encoding =>
  Option.match(
    Option.liftPredicate(JSON_ENCODING, () =>
      headerStartsWith(request, "content-type")(JSON_CONTENT_TYPE),
    ),
    { onSome: (json) => json, onNone: () => PROTOBUF_ENCODING },
  );

const receive =
  (store: Store, request: HttpServerRequest.HttpServerRequest) =>
  (
    endpoint: Endpoint,
  ): Effect.Effect<HttpServerResponse.HttpServerResponse, HttpServerError.HttpServerError> =>
    Effect.gen(function* receiveExport() {
      const encoding = encodingOf(request);
      const buffer = yield* request.arrayBuffer;
      const raw = new Uint8Array(buffer);
      const body = yield* gunzipWhen(headerStartsWith(request, "content-encoding")("gzip"))(raw);
      const decoded = yield* encoding.decode(endpoint)(body);
      yield* store(endpoint)(decoded);
      return encoding.respond(endpoint);
    }).pipe(
      Effect.catchTags({
        MalformedExport: (malformed) =>
          Effect.succeed(HttpServerResponse.text(malformed.message, { status: HTTP_BAD_REQUEST })),
        ForwardFailed: (unforwarded) =>
          Effect.succeed(
            HttpServerResponse.text(unforwarded.message, { status: HTTP_SERVICE_UNAVAILABLE }),
          ),
      }),
    );

const exportRequest = (
  store: Store,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  HttpServerError.HttpServerError,
  HttpServerRequest.HttpServerRequest
> =>
  HttpServerRequest.HttpServerRequest.pipe(
    Effect.flatMap((request) =>
      Option.match(
        Array.findFirst(ENDPOINTS, ({ httpPath }) => httpPath === request.url),
        {
          onNone: () => Effect.succeed(HttpServerResponse.empty({ status: HTTP_NOT_FOUND })),
          onSome: receive(store, request),
        },
      ),
    ),
  );

export const serveHttp = (store: Store): Effect.Effect<string, never, Scope.Scope> =>
  Layer.build(layerTest).pipe(
    Effect.orDie,
    Effect.map(Context.get(HttpServer.HttpServer)),
    Effect.tap((server) => server.serve(exportRequest(store))),
    Effect.map((server) => originOf(server.address)),
  );
