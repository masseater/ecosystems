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

/**
 * Size of the gRPC message prefix: a compression flag and a four-byte length.
 * @hime5 workers-otel.grpc.frame-header-bytes
 */
const FRAME_HEADER_BYTES = 5;

/**
 * Byte where the message length starts in a gRPC frame prefix.
 * @hime5 workers-otel.grpc.length-offset
 */
const LENGTH_OFFSET = 1;

/**
 * Flag value marking a gRPC message as compressed.
 * @hime5 workers-otel.grpc.compressed-flag
 */
const COMPRESSED_FLAG = 1;

/**
 * Position of the compression flag in a gRPC frame.
 * @hime5 workers-otel.grpc.first-byte
 */
const FIRST_BYTE = 0;

/**
 * Port number that lets the system pick an unused port for the gRPC endpoint.
 * @hime5 workers-otel.grpc.any-free-port
 */
const ANY_FREE_PORT = 0;

/**
 * gRPC status codes the receiver answers with and checks on forwarded calls.
 * @hime5 workers-otel.grpc.status
 */
export const GrpcStatus = {
  ok: "0",
  invalidArgument: "3",
  unimplemented: "12",
  unavailable: "14",
} as const;

/** Prefixes a message with the uncompressed gRPC length header. */
export const frame = (message: Uint8Array): Uint8Array => {
  const framed = new Uint8Array(FRAME_HEADER_BYTES + message.length);
  new DataView(framed.buffer).setUint32(LENGTH_OFFSET, message.length);
  framed.set(message, FRAME_HEADER_BYTES);
  return framed;
};

/** Answers a gRPC call with a message and a status trailer. */
const reply =
  (request: HttpServerRequest.HttpServerRequest) =>
  (status: string, message: Uint8Array): HttpServerResponse.HttpServerResponse => {
    toServerResponse(request).addTrailers({ "grpc-status": status });
    return HttpServerResponse.uint8Array(message, { contentType: "application/grpc" });
  };

/** Answers a gRPC call with an empty body and an error status. */
const rejected =
  (request: HttpServerRequest.HttpServerRequest, status: string) =>
  (): HttpServerResponse.HttpServerResponse =>
    reply(request)(status, new Uint8Array());

/** Answers a gRPC export with an OK status and an empty export response. */
const accepted =
  (request: HttpServerRequest.HttpServerRequest, endpoint: Endpoint) =>
  (): HttpServerResponse.HttpServerResponse =>
    reply(request)(GrpcStatus.ok, frame(emptyResponse(endpoint)));

/** Unframes and decodes one gRPC export, stores it, and maps failures to gRPC statuses. */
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

/** Routes a gRPC call to the OTLP service its path names, or answers unimplemented. */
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

/** Starts the OTLP gRPC endpoint on a free loopback port and returns its origin. */
export const serveGrpc = (store: Store): Effect.Effect<string, never, Scope.Scope> =>
  makeNodeHttpServer(() => createServer(), { port: ANY_FREE_PORT, host: LOOPBACK }).pipe(
    Effect.orDie,
    Effect.tap((server) => server.serve(exportCall(store))),
    Effect.map((server) => originOf(server.address)),
  );
