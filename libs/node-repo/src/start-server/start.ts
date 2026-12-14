import { Config, Effect, FileSystem, Option, Schema } from "effect";
import type { PlatformError, Scope } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Location } from "#/model-server/index.ts";

/**
 * @hime5 node-repo.start.server-arguments
 * @internal
 */
export const ServerArguments = Schema.Struct({
  socket: Schema.String,
  cache: Schema.String,
  idleMillis: Schema.Int,
  engine: Schema.optionalKey(Schema.String),
});

const encodeArguments = Schema.encodeEffect(Schema.fromJsonString(ServerArguments));

/**
 * @hime5 node-repo.start.start-options
 * @internal
 */
export interface StartOptions {
  readonly server: string;
  readonly idleMillis: number;
  readonly engine: Option.Option<string>;
}

const spawnDetached = Effect.fnUntraced(function* spawnDetached(
  server: string,
  argument: string,
  compileCache: string,
): Effect.fn.Return<
  void,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const cache = yield* Config.String("NODE_COMPILE_CACHE").pipe(
    Config.withDefault(compileCache),
    Effect.orElseSucceed(() => compileCache),
  );
  const command = ChildProcess.make(globalThis.process.execPath, [server, argument], {
    detached: true,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    env: { NODE_COMPILE_CACHE: cache },
    extendEnv: true,
  });
  const handle = yield* spawner.spawn(command);
  yield* Effect.asVoid(handle.unref);
});

/** @internal */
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
  yield* spawnDetached(options.server, argument, `${location.cache}/compile-cache`);
}, Effect.scoped);
