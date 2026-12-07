import { Effect, FileSystem, Option, Schema } from "effect";
import type { PlatformError, Scope } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Location } from "#/model-server/index.ts";

/**
 * Settings a detached model server receives from its starter: socket, cache directory, idle timeout
 * and an optional engine module.
 * @internal
 */
export const ServerArguments = Schema.Struct({
  socket: Schema.String,
  cache: Schema.String,
  idleMillis: Schema.Int,
  engine: Schema.optionalKey(Schema.String),
});

/** Serializes the server settings into the single JSON argument passed to the child process. */
const encodeArguments = Schema.encodeEffect(Schema.fromJsonString(ServerArguments));

/**
 * What a caller chooses when starting a model server: the server script, its idle timeout and an
 * optional engine module.
 * @internal
 */
export interface StartOptions {
  readonly server: string;
  readonly idleMillis: number;
  readonly engine: Option.Option<string>;
}

/**
 * Launches the server script as a detached Node process with no stdio, so it outlives the caller.
 */
const spawnDetached = Effect.fnUntraced(function* spawnDetached(
  server: string,
  argument: string,
): Effect.fn.Return<
  void,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const command = ChildProcess.make(globalThis.process.execPath, [server, argument], {
    detached: true,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  const handle = yield* spawner.spawn(command);
  yield* Effect.asVoid(handle.unref);
});

/**
 * Creates the cache directory and launches a background model server for a socket location.
 * @internal
 */
export const startServer = Effect.fnUntraced(function* startServer(
  location: Location,
  options: StartOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(location.cache, { recursive: true });
  const engine = Option.match(options.engine, {
    onNone: () => ({}),
    onSome: (path) => ({ engine: path }),
  });
  const argument = yield* encodeArguments({
    socket: location.socket,
    cache: location.cache,
    idleMillis: options.idleMillis,
    ...engine,
  });
  yield* spawnDetached(options.server, argument);
}, Effect.scoped);
