import { Duration, Effect, Layer, Schedule } from "effect";
import type { Scope } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import type { Rpc, RpcClientError, RpcGroup } from "effect/rpc";
import { Socket } from "effect/socket";

import { ENDPOINT_FILE, urlIn } from "#/contract/index.ts";

/** @hime5 local-rpc-server.connect.read-interval */
const READ_INTERVAL = Duration.fromInputUnsafe("1 second");

/** @hime5 local-rpc-server.connect.protocol-options */
type ProtocolOptions = Readonly<{
  retryTransientErrors: boolean;
  openTimeout?: Duration.Input | undefined;
}>;

type Client<Rpcs extends Rpc.Any> = RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>;

const protocolLayer = (
  url: string | Effect.Effect<string>,
  { retryTransientErrors, ...open }: ProtocolOptions,
): Layer.Layer<RpcClient.Protocol> =>
  RpcClient.layerProtocolSocket({ retryTransientErrors }).pipe(
    Layer.provide(RpcSerialization.layerJsonRpc()),
    Layer.provide(Socket.layerWebSocket(url, open)),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );

const clientOf = <Rpcs extends Rpc.Any>(
  rpcs: RpcGroup.RpcGroup<Rpcs>,
  protocol: Layer.Layer<RpcClient.Protocol>,
): Effect.Effect<Client<Rpcs>, never, Rpc.MiddlewareClient<Rpcs> | Scope.Scope> =>
  Layer.build(protocol).pipe(
    Effect.flatMap((context) => RpcClient.make(rpcs).pipe(Effect.provideContext(context))),
  );

/** @internal */
export const connectOnce = <Rpcs extends Rpc.Any>(
  rpcs: RpcGroup.RpcGroup<Rpcs>,
  url: string,
  openTimeout: Duration.Input,
): Effect.Effect<Client<Rpcs>, never, Rpc.MiddlewareClient<Rpcs> | Scope.Scope> =>
  clientOf(rpcs, protocolLayer(url, { retryTransientErrors: false, openTimeout }));

/** @stability experimental */
export const connect = <Rpcs extends Rpc.Any, Failure, Requirements>(
  rpcs: RpcGroup.RpcGroup<Rpcs>,
  readEndpoint: (file: string) => Effect.Effect<string, Failure, Requirements>,
): Effect.Effect<Client<Rpcs>, never, Requirements | Rpc.MiddlewareClient<Rpcs> | Scope.Scope> =>
  Effect.gen(function* connecting() {
    const services = yield* Effect.context<Requirements>();
    const url = readEndpoint(ENDPOINT_FILE).pipe(
      Effect.flatMap(urlIn),
      Effect.retry({ schedule: Schedule.spaced(READ_INTERVAL) }),
      Effect.orDie,
      Effect.provideContext(services),
    );
    return yield* clientOf(rpcs, protocolLayer(url, { retryTransientErrors: true }));
  });
