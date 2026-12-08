import { createServer } from "node:http2";

import { make as makeNodeHttpServer } from "@effect/platform-node/NodeHttpServer";
import { toServerResponse } from "@effect/platform-node/NodeHttpServerRequest";
import type { Scope } from "effect";
import { Array, Effect, Option } from "effect";
import type { HttpServerError } from "effect/http";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import type { Endpoint, Store } from "./protocol.ts";
import {
  ENDPOINTS,
  emptyResponse,
  fromProtobuf,
  gunzipWhen,
  LOOPBACK,
  originOf,
} from "./protocol.ts";

/** @hime5 workers-otel.grpc.frame-header-bytes */
const FRAME_HEADER_BYTES = 5;

/** @hime5 workers-otel.grpc.length-offset */
const LENGTH_OFFSET = 1;

/** @hime5 workers-otel.grpc.compressed-flag */
const COMPRESSED_FLAG = 1;

/** @hime5 workers-otel.grpc.first-byte */
const FIRST_BYTE = 0;

/** @hime5 workers-otel.grpc.any-free-port */
const ANY_FREE_PORT = 0;

/** @hime5 workers-otel.grpc.status */
export const GrpcStatus = {
  ok: "0",
  invalidArgument: "3",
  unimplemented: "12",
  unavailable: "14",
} as const;

export const frame = (message: Uint8Array): Uint8Array => {
  const framed = new Uint8Array(FRAME_HEADER_BYTES + message.length);
  new DataView(framed.buffer).setUint32(LENGTH_OFFSET, message.length);
  framed.set(message, FRAME_HEADER_BYTES);
  return framed;
};

const reply =
  (request: HttpServerRequest.HttpServerRequest) =>
  (status: string, message: Uint8Array): HttpServerResponse.HttpServerResponse => {
    toServerResponse(request).addTrailers({ "grpc-status": status });
    return HttpServerResponse.uint8Array(message, { contentType: "application/grpc" });
  };

const rejected =
  (request: HttpServerRequest.HttpServerRequest, status: string) =>
  (): HttpServerResponse.HttpServerResponse =>
    reply(request)(status, new Uint8Array());

const accepted =
  (request: HttpServerRequest.HttpServerRequest, endpoint: Endpoint) =>
  (): HttpServerResponse.HttpServerResponse =>
    reply(request)(GrpcStatus.ok, frame(emptyResponse(endpoint)));

const receive =
  (store: Store, request: HttpServerRequest.HttpServerRequest) =>
  (
    endpoint: Endpoint,
  ): Effect.Effect<HttpServerResponse.HttpServerResponse, HttpServerError.HttpServerError> =>
    request.arrayBuffer.pipe(
      Effect.map((buffer) => new Uint8Array(buffer)),
      Effect.flatMap((framed) =>
        gunzipWhen(
          framed[FIRST_BYTE] === COMPRESSED_FLAG && request.headers["grpc-encoding"] === "gzip",
        )(framed.subarray(FRAME_HEADER_BYTES)),
      ),
      Effect.flatMap(fromProtobuf(endpoint)),
      Effect.flatMap(store(endpoint)),
      Effect.map(accepted(request, endpoint)),
      Effect.catchTags({
        MalformedExport: () => Effect.sync(rejected(request, GrpcStatus.invalidArgument)),
        ForwardFailed: () => Effect.sync(rejected(request, GrpcStatus.unavailable)),
      }),
    );

const exportCall = (
  store: Store,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  HttpServerError.HttpServerError,
  HttpServerRequest.HttpServerRequest
> =>
  HttpServerRequest.HttpServerRequest.pipe(
    Effect.flatMap((request) =>
      Option.match(
        Array.findFirst(ENDPOINTS, ({ grpcPath }) => grpcPath === request.url),
        {
          onNone: () =>
            Effect.sync(() => reply(request)(GrpcStatus.unimplemented, new Uint8Array())),
          onSome: receive(store, request),
        },
      ),
    ),
  );

export const serveGrpc = (store: Store): Effect.Effect<string, never, Scope.Scope> =>
  makeNodeHttpServer(() => createServer(), { port: ANY_FREE_PORT, host: LOOPBACK }).pipe(
    Effect.orDie,
    Effect.tap((server) => server.serve(exportCall(store))),
    Effect.map((server) => originOf(server.address)),
  );
