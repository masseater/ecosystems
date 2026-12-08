import { layerWebSocket } from "@effect/platform-node/NodeSocketServer";
import { Effect, Layer } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { HOST, ServerToken, serverTokenLayer } from "#/endpoint/index.ts";
import { endpointFileLayer } from "#/serve-socket/endpoint-file-layer.ts";

/** @hime5 node-repo.transport-layer.any-port Port zero, letting the operating system pick a free port for the socket server. */
const ANY_PORT = 0;

/** @hime5 node-repo.transport-layer.socket-server-layer WebSocket server on the local host that accepts only clients presenting the server token. */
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

/** @hime5 node-repo.transport-layer.transport-layer RPC protocol over the token-guarded WebSocket server with JSON-RPC serialization, which also writes the endpoint file clients read to connect. @internal */
export const transportLayer = Layer.mergeAll(
  RpcServer.layerProtocolSocketServer,
  endpointFileLayer,
).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketServerLayer),
  Layer.provideMerge(serverTokenLayer),
);
