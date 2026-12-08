import { NodeSocketServer } from "@effect/platform-node-shared";
import {
  Duration,
  Effect,
  FiberSet,
  FileSystem,
  Layer,
  Option,
  Path,
  Ref,
  Semaphore,
} from "effect";
import type { Scope } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";
import type { SocketServer } from "effect/socket";

import { Engine } from "#/model-engine/index.ts";
import { probe, ModelRpcs } from "#/model-server/index.ts";
import type {
  EmbedPayload,
  ModelKey,
  ModelServerError,
  Status,
  Vectors,
  Location,
} from "#/model-server/index.ts";

import { makeActivity, remember, tracked, untilIdle } from "./activity.ts";
import type { Activity } from "./activity.ts";
import { acquireLock } from "./lock.ts";

/** @hime5 node-repo.serve.lock-timeout-seconds Seconds a starting server waits for another process to release the socket lock. */
const LOCK_TIMEOUT_SECONDS = 10;

/** @hime5 node-repo.serve.lock-timeout How long a starting server waits for the socket lock before giving up. */
const LOCK_TIMEOUT = Duration.seconds(LOCK_TIMEOUT_SECONDS);

/** @hime5 node-repo.serve.private-directory Permissions of the socket directory, so only the owner can reach the model server. */
const PRIVATE_DIRECTORY = 0o700;

/** @hime5 node-repo.serve.single Permit count that lets only one model operation use the engine at a time. */
const SINGLE = 1;

/** @internal */
export interface ServeOptions {
  readonly location: Location;
  readonly idle: Duration.Duration;
}

const statusOf = (activity: Activity): Effect.Effect<Status> =>
  Ref.get(activity.models).pipe(
    Effect.map((models) => ({ pid: globalThis.process.pid, models: [...models] })),
  );

const makeHandlers = Effect.fnUntraced(function* makeHandlers(activity: Activity) {
  const engine = yield* Engine;
  const serial = yield* Semaphore.make(SINGLE);
  const background = yield* FiberSet.make();
  const exclusive = <Value>(
    effect: Effect.Effect<Value, ModelServerError>,
  ): Effect.Effect<Value, ModelServerError> =>
    effect.pipe(Semaphore.withPermits(serial, SINGLE), tracked(activity));
  const load = (key: ModelKey): Effect.Effect<void, ModelServerError> =>
    exclusive(engine.load(key)).pipe(Effect.andThen(remember(activity)(key)));
  const warm = (key: ModelKey): Effect.Effect<void> =>
    load(key).pipe(Effect.ignore, FiberSet.run(background), Effect.asVoid);
  const remembered = remember(activity);
  const embed = (payload: EmbedPayload): Effect.Effect<Vectors, ModelServerError> => {
    const vectors = exclusive(engine.embed(payload));
    return vectors.pipe(Effect.tap(() => remembered(payload)));
  };
  return ModelRpcs.of({
    Embed: embed,
    Load: load,
    Warm: warm,
    Status: () => statusOf(activity),
  });
});

const serverLayer = (
  socket: string,
  activity: Activity,
): Layer.Layer<never, SocketServer.SocketServerError, Engine> => {
  const handlers = ModelRpcs.toLayer(makeHandlers(activity));
  return RpcServer.layer(ModelRpcs).pipe(
    Layer.provide(handlers),
    Layer.provide(RpcServer.layerProtocolSocketServer),
    Layer.provide(NodeSocketServer.layer({ path: socket })),
    Layer.provide(RpcSerialization.layerNdjson),
  );
};

const listen = Effect.fnUntraced(function* listen(
  location: Location,
  activity: Activity,
  scope: Scope.Scope,
) {
  const fs = yield* FileSystem.FileSystem;
  yield* acquireLock(LOCK_TIMEOUT)(`${location.socket}.lock`);
  const running = yield* probe(location.socket);
  if (Option.isSome(running)) {
    return false;
  }
  yield* fs.remove(location.socket, { force: true });
  yield* Layer.buildWithScope(serverLayer(location.socket, activity), scope);
  return true;
}, Effect.scoped);

/** @internal */
export const serve = Effect.fnUntraced(function* serve({ location, idle }: ServeOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scope = yield* Effect.scope;
  yield* fs.makeDirectory(path.dirname(location.socket), {
    recursive: true,
    mode: PRIVATE_DIRECTORY,
  });
  const activity = yield* makeActivity();
  const started = yield* listen(location, activity, scope);
  if (started) {
    yield* untilIdle(idle)(activity);
  }
  return started;
});
