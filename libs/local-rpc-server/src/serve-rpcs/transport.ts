import { layerWebSocket } from "@effect/platform-node-shared/NodeSocketServer";
import { Effect, Layer } from "effect";
import type { FileSystem, Path } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { HOST } from "#/contract/index.ts";

import { endpointFileLayer } from "./endpoint-file.ts";
import { ServerToken, serverTokenLayer } from "./token.ts";

/** @hime5 local-rpc-server.transport.any-port */
const ANY_PORT = 0;

/** @hime5 local-rpc-server.transport.socket-server-layer */
const socketServerLayer = Layer.unwrap(
  Effect.gen(function* socketServer() {
    const { presentedBy } = yield* ServerToken;
    return layerWebSocket({ host: HOST, port: ANY_PORT, verifyClient: presentedBy });
  }),
).pipe(Layer.orDie);

/** @internal */
export const transportLayer = (
  directory: string,
): Layer.Layer<RpcServer.Protocol, never, FileSystem.FileSystem | Path.Path> =>
  Layer.mergeAll(RpcServer.layerProtocolSocketServer, endpointFileLayer(directory)).pipe(
    Layer.provide(RpcSerialization.layerJsonRpc()),
    Layer.provide(socketServerLayer),
    Layer.provide(serverTokenLayer),
  );
