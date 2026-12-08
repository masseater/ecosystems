import { layerWebSocket } from "@effect/platform-node/NodeSocketServer";
import { Effect, Layer } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { HOST, ServerToken, serverTokenLayer } from "#/endpoint/index.ts";
import { endpointFileLayer } from "#/serve-socket/endpoint-file-layer.ts";

/**
 * Port zero, letting the operating system pick a free port for the socket server.
 * @hime5 node-repo.transport-layer.any-port
 */
const ANY_PORT = 0;

/**
 * WebSocket server on the local host that accepts only clients presenting the server token.
 * @hime5 node-repo.transport-layer.socket-server-layer
 */
const socketServerLayer = Layer.unwrap(
  Effect.gen(function* socketServer() {
    const { presentedBy } = yield* ServerToken;
    return layerWebSocket({
      host: HOST,
      port: ANY_PORT,
      verifyClient: presentedBy,
    });
  }),
);

/**
 * RPC protocol over the token-guarded WebSocket server with JSON-RPC serialization, which also
 * writes the endpoint file clients read to connect.
 * @internal
 * @hime5 node-repo.transport-layer.transport-layer
 */
export const transportLayer = Layer.mergeAll(
  RpcServer.layerProtocolSocketServer,
  endpointFileLayer,
).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketServerLayer),
  Layer.provideMerge(serverTokenLayer),
);
