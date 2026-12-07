import { Effect, Layer } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { Socket } from "effect/socket";

import { ServerUrl } from "#/endpoint/index.ts";

/**
 * WebSocket connection to the server URL the environment names.
 * @hime5 node-repo.client.socket-layer
 */
const socketLayer = Layer.unwrap(
  Effect.gen(function* socket() {
    const { url } = yield* ServerUrl;
    return Socket.layerWebSocket(url);
  }),
);

/**
 * RPC transport over that WebSocket with JSON-RPC encoding, retrying transient connection failures.
 * @internal
 * @hime5 node-repo.client.socket-protocol-layer
 */
export const socketProtocolLayer = RpcClient.layerProtocolSocket({
  retryTransientErrors: true,
}).pipe(
  Layer.provide(RpcSerialization.layerJsonRpc()),
  Layer.provide(socketLayer),
  Layer.provide(Socket.layerWebSocketConstructorGlobal),
);
