import { layerWebSocket } from "@effect/platform-node-shared/NodeSocketServer";
import { Effect, Layer } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { HOST, ServerToken, serverTokenLayer } from "#/endpoint/index.ts";
import { endpointFileLayer } from "#/serve-socket/endpoint-file-layer.ts";

/** @hime5 node-repo.transport-layer.any-port */
const ANY_PORT = 0;

/** @hime5 node-repo.transport-layer.socket-server-layer */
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
 * @hime5 node-repo.transport-layer.transport-layer
 * @internal
 */
export const transportLayer = Layer.mergeAll(
  RpcServer.layerProtocolSocketServer,
  endpointFileLayer,
).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketServerLayer),
  Layer.provideMerge(serverTokenLayer),
);
