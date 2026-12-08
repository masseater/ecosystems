import { Effect, Layer } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { Socket } from "effect/socket";

import { ServerUrl } from "#/endpoint/index.ts";

/** @hime5 node-repo.client.socket-layer WebSocket connection to the server URL the environment names. */
const socketLayer = Layer.unwrap(
  Effect.gen(function* socket() {
    const { url } = yield* ServerUrl;
    return Socket.layerWebSocket(url);
  }),
);

/** @hime5 node-repo.client.socket-protocol-layer RPC transport over that WebSocket with JSON-RPC encoding, retrying transient connection failures. @internal */
export const socketProtocolLayer = RpcClient.layerProtocolSocket({
  retryTransientErrors: true,
}).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketLayer),
  Layer.provide(Socket.layerWebSocketConstructorGlobal),
);
