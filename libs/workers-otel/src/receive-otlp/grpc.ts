import { createServer } from "node:http2";
import type {
  Http2Server,
  Http2ServerRequest,
  Http2ServerResponse,
  ServerHttp2Session,
} from "node:http2";

import type { Scope } from "effect";
import { Array, Effect, Exit, Option, Predicate } from "effect";

import type { Endpoint, Store } from "./protocol.ts";
import {
  ENDPOINTS,
  LOOPBACK,
  MalformedExport,
  emptyResponse,
  fromProtobuf,
  gunzipWhen,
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

/** @hime5 workers-otel.grpc.http-ok */
const HTTP_OK = 200;

/** @hime5 workers-otel.grpc.encoder */
const encoder = new TextEncoder();

/** @hime5 workers-otel.grpc.status */
export const GrpcStatus = {
  ok: "0",
  invalidArgument: "3",
  unimplemented: "12",
  unavailable: "14",
} as const;

/** @hime5 workers-otel.grpc.reply */
interface GrpcReply {
  readonly status: string;
  readonly body: Uint8Array;
}

export const frame = (message: Uint8Array): Uint8Array => {
  const framed = new Uint8Array(FRAME_HEADER_BYTES + message.length);
  new DataView(framed.buffer).setUint32(LENGTH_OFFSET, message.length);
  framed.set(message, FRAME_HEADER_BYTES);
  return framed;
};

const toBytes = (chunk: Uint8Array | string): Uint8Array => {
  if (Predicate.isString(chunk)) {
    return encoder.encode(chunk);
  }
  return chunk;
};

const concatBytes = (chunks: readonly Uint8Array[]): Uint8Array => {
  let total = FIRST_BYTE;
  for (const chunk of chunks) {
    total += chunk.length;
  }
  const combined = new Uint8Array(total);
  let offset = FIRST_BYTE;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  return combined;
};

const readBody = (request: Http2ServerRequest): Effect.Effect<Uint8Array, MalformedExport> =>
  Effect.callback((resume) => {
    const chunks: Uint8Array[] = [];
    request.on("data", (chunk: Uint8Array | string) => {
      chunks.push(toBytes(chunk));
    });
    request.once("end", () => {
      resume(Effect.succeed(concatBytes(chunks)));
    });
    request.once("error", (error: Error) => {
      const failed = MalformedExport.make({ message: String(error) });
      resume(Effect.fail(failed));
    });
  });

const writeGrpc = (response: Http2ServerResponse, reply: GrpcReply): void => {
  response.writeHead(HTTP_OK, { "content-type": "application/grpc" });
  response.addTrailers({ "grpc-status": reply.status });
  response.end(reply.body);
};

const rejected = (status: string) => (): GrpcReply => ({
  status,
  body: new Uint8Array(),
});

const accepted = (endpoint: Endpoint) => (): GrpcReply => ({
  status: GrpcStatus.ok,
  body: frame(emptyResponse(endpoint)),
});

const isGzipEncoded = (request: Http2ServerRequest): boolean => {
  const encoding = request.headers["grpc-encoding"];
  if (Predicate.isString(encoding)) {
    return encoding === "gzip";
  }
  if (Array.isArray(encoding)) {
    return Option.exists(Array.head(encoding), (value) => value === "gzip");
  }
  return false;
};

const receive =
  (store: Store, request: Http2ServerRequest) =>
  (endpoint: Endpoint): Effect.Effect<GrpcReply> =>
    readBody(request).pipe(
      Effect.flatMap((framed) =>
        gunzipWhen(framed[FIRST_BYTE] === COMPRESSED_FLAG && isGzipEncoded(request))(
          framed.subarray(FRAME_HEADER_BYTES),
        ),
      ),
      Effect.flatMap(fromProtobuf(endpoint)),
      Effect.flatMap(store(endpoint)),
      Effect.map(accepted(endpoint)),
      Effect.catchTags({
        MalformedExport: () => Effect.sync(rejected(GrpcStatus.invalidArgument)),
        ForwardFailed: () => Effect.sync(rejected(GrpcStatus.unavailable)),
      }),
    );

const exportCall = (store: Store, request: Http2ServerRequest): Effect.Effect<GrpcReply> =>
  Option.match(
    Array.findFirst(ENDPOINTS, ({ grpcPath }) => grpcPath === request.url),
    {
      onNone: () =>
        Effect.succeed<GrpcReply>({ status: GrpcStatus.unimplemented, body: new Uint8Array() }),
      onSome: receive(store, request),
    },
  );

const listenGrpc = (server: Http2Server): Effect.Effect<string> =>
  Effect.callback((resume) => {
    server.once("error", (error) => {
      resume(Effect.die(error));
    });
    server.listen(ANY_FREE_PORT, LOOPBACK, () => {
      const address = server.address();
      if (Predicate.isObject(address)) {
        resume(Effect.succeed(originOf(address)));
        return;
      }
      resume(Effect.succeed(""));
    });
  });

const closeGrpc = (
  server: Http2Server,
  sessions: ReadonlySet<ServerHttp2Session>,
): Effect.Effect<void> =>
  Effect.callback((resume) => {
    for (const session of sessions) {
      session.close();
    }
    if (!server.listening) {
      resume(Effect.void);
      return;
    }
    server.close(() => {
      resume(Effect.void);
    });
  });

export const serveGrpc = (store: Store): Effect.Effect<string, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const sessions = new Set<ServerHttp2Session>();
      const server = createServer((request, response) => {
        Effect.runCallback(exportCall(store, request), {
          onExit: (exit) => {
            if (Exit.isSuccess(exit)) {
              writeGrpc(response, exit.value);
            } else {
              writeGrpc(response, { status: GrpcStatus.unavailable, body: new Uint8Array() });
            }
          },
        });
      });
      server.on("session", (session) => {
        sessions.add(session);
        session.once("close", () => {
          sessions.delete(session);
        });
      });
      return { server, sessions };
    }),
    ({ server, sessions }) => closeGrpc(server, sessions),
  ).pipe(Effect.flatMap(({ server }) => listenGrpc(server)));
