import { NodeSocket } from "@effect/platform-node-shared";
import { Duration, Effect, Layer, Option, Schedule } from "effect";
import type { Scope } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import type { RpcClientError } from "effect/rpc";
import type { Socket } from "effect/socket";

import { ModelRpcs } from "./rpc.ts";
import type { Status } from "./rpc.ts";

/** @hime5 node-repo.model-server-client.retry-millis Milliseconds between attempts to reach a model server that is starting. */
const RETRY_MILLIS = 50;

/** @hime5 node-repo.model-server-client.probe-timeout-seconds Seconds a status probe waits before deciding no server answers. */
const PROBE_TIMEOUT_SECONDS = 2;

/** @hime5 node-repo.model-server-client.retry Interval between attempts to reach a model server that is starting. */
const RETRY = Duration.millis(RETRY_MILLIS);

/** @hime5 node-repo.model-server-client.probe-timeout Time a status probe waits before deciding no server answers. */
const PROBE_TIMEOUT = Duration.seconds(PROBE_TIMEOUT_SECONDS);

/** @internal */
export type ModelClient = RpcClient.FromGroup<typeof ModelRpcs, RpcClientError.RpcClientError>;

interface Retrying {
  readonly retryTransientErrors: boolean;
  readonly retryPolicy: Schedule.Schedule<number>;
  readonly onTransientError: () => Effect.Effect<void>;
}

const retrying = (start: Effect.Effect<void>): Retrying => ({
  retryTransientErrors: true,
  retryPolicy: Schedule.spaced(RETRY),
  onTransientError: () => start,
});

const protocol = (
  socket: string,
  onOpenError: Option.Option<Effect.Effect<void>>,
): Layer.Layer<RpcClient.Protocol, Socket.SocketError> =>
  onOpenError.pipe(
    Option.match({
      onNone: () => ({ retryTransientErrors: false }),
      onSome: retrying,
    }),
    RpcClient.layerProtocolSocket,
    Layer.provide(NodeSocket.layerNet({ path: socket })),
    Layer.provide(RpcSerialization.layerNdjson),
  );

/** @internal */
export interface ClientUse<Value, Failure, Requirements> {
  readonly socket: string;
  readonly onOpenError: Option.Option<Effect.Effect<void>>;
  readonly use: (client: ModelClient) => Effect.Effect<Value, Failure, Requirements>;
}

/** @internal */
export const withClient = <Value, Failure, Requirements>({
  socket,
  onOpenError,
  use,
}: ClientUse<Value, Failure, Requirements>): Effect.Effect<
  Value,
  Failure | Socket.SocketError,
  Exclude<Requirements, Scope.Scope>
> =>
  Layer.build(protocol(socket, onOpenError)).pipe(
    Effect.flatMap((context) => ModelRpcs.pipe(RpcClient.make, Effect.provideContext(context))),
    Effect.flatMap(use),
    Effect.scoped,
  );

/** @internal */
export const probe = (socket: string): Effect.Effect<Option.Option<Status>> =>
  withClient({ socket, onOpenError: Option.none(), use: (client) => client.Status() }).pipe(
    Effect.timeoutOption(PROBE_TIMEOUT),
    Effect.orElseSucceed(Option.none),
  );
