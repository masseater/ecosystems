import { layerWebSocket } from "@effect/platform-node/NodeSocketServer";
import { Effect, Layer } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { HOST, ServerToken, serverTokenLayer } from "#/entities/endpoint/index.ts";
import { endpointFileLayer } from "#/features/serve-socket/model/endpoint-file-layer.ts";

const ANY_PORT = 0;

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

/** @internal */
export const transportLayer = Layer.mergeAll(
  RpcServer.layerProtocolSocketServer,
  endpointFileLayer,
).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketServerLayer),
  Layer.provideMerge(serverTokenLayer),
);
