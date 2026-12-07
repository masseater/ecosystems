import { NodeSocket } from "@effect/platform-node-shared";
import { Duration, Effect, Layer, Option, Schedule } from "effect";
import type { Scope } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import type { RpcClientError } from "effect/rpc";
import type { Socket } from "effect/socket";

import { ModelRpcs } from "./rpc.ts";
import type { Status } from "./rpc.ts";

/**
 * Milliseconds between attempts to reach a model server that is starting.
 * @hime5 node-repo.model-server-client.retry-millis
 */
const RETRY_MILLIS = 50;

/**
 * Seconds a status probe waits before deciding no server answers.
 * @hime5 node-repo.model-server-client.probe-timeout-seconds
 */
const PROBE_TIMEOUT_SECONDS = 2;

/**
 * Interval between attempts to reach a model server that is starting.
 * @hime5 node-repo.model-server-client.retry
 */
const RETRY = Duration.millis(RETRY_MILLIS);

/**
 * Time a status probe waits before deciding no server answers.
 * @hime5 node-repo.model-server-client.probe-timeout
 */
const PROBE_TIMEOUT = Duration.seconds(PROBE_TIMEOUT_SECONDS);

/**
 * RPC client for the model server's embed, load, warm and status calls.
 * @internal
 */
export type ModelClient = RpcClient.FromGroup<typeof ModelRpcs, RpcClientError.RpcClientError>;

/** Socket protocol settings that keep retrying while a server is started. */
interface Retrying {
  readonly retryTransientErrors: boolean;
  readonly retryPolicy: Schedule.Schedule<number>;
  readonly onTransientError: () => Effect.Effect<void>;
}

/** Settings that start a server on the first failed connection and retry at a fixed interval. */
const retrying = (start: Effect.Effect<void>): Retrying => ({
  retryTransientErrors: true,
  retryPolicy: Schedule.spaced(RETRY),
  onTransientError: () => start,
});

/** Socket RPC protocol to the server, retrying only when a way to start the server is given. */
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

/**
 * Socket to connect to, how to start a server when none answers, and the work to do with the
 * client.
 * @internal
 */
export interface ClientUse<Value, Failure, Requirements> {
  readonly socket: string;
  readonly onOpenError: Option.Option<Effect.Effect<void>>;
  readonly use: (client: ModelClient) => Effect.Effect<Value, Failure, Requirements>;
}

/**
 * Connects to the model server, runs the given work with the client and closes the connection
 * afterwards.
 * @internal
 */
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

/**
 * Asks a model server for its status, answering none when nothing responds in time.
 * @internal
 */
export const probe = (socket: string): Effect.Effect<Option.Option<Status>> =>
  withClient({ socket, onOpenError: Option.none(), use: (client) => client.Status() }).pipe(
    Effect.timeoutOption(PROBE_TIMEOUT),
    Effect.orElseSucceed(Option.none),
  );
