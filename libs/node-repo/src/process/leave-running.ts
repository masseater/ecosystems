import { ByteSize, Effect, FileSystem, Path, Schema } from "effect";
import type { PlatformError, Scope } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";

import { placeOf } from "#/local-state/index.ts";

/** @hime5 node-repo.process.leave-running.owner */
const OWNER = "node-repo";

/** @hime5 node-repo.process.leave-running.log-extension */
const LOG_EXTENSION = ".log";

/** @hime5 node-repo.process.leave-running.longest-log */
const LONGEST_LOG = ByteSize.fromInputUnsafe("1 MiB");

/** @hime5 node-repo.process.leave-running.older-log-extension */
const OLDER_LOG_EXTENSION = ".1";

const logOf = (file: string): Effect.Effect<string, never, Path.Path> =>
  placeOf({ owner: OWNER, name: `${file}${LOG_EXTENSION}` });

const isFull = (
  log: string,
): Effect.Effect<boolean, PlatformError.PlatformError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.stat(log)),
    Effect.map(({ size }) => ByteSize.isGreaterThan(size, LONGEST_LOG)),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(false)),
  );

const descriptorOf = Schema.decodeUnknownEffect(Schema.Struct({ fd: Schema.Int }));

const openedLog = Effect.fn(function* openedLog(
  log: string,
): Effect.fn.Return<
  number,
  PlatformError.PlatformError,
  Path.Path | FileSystem.FileSystem | Scope.Scope
> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(path.dirname(log), { recursive: true });
  if (yield* isFull(log)) {
    yield* fs.rename(log, `${log}${OLDER_LOG_EXTENSION}`);
  }
  const opened = yield* fs.open(log, { flag: "a" });
  const { fd } = yield* descriptorOf(opened).pipe(Effect.orDie);
  return fd;
});

/** @stability experimental */
export const leaveRunning = Effect.fn(function* leaveRunning(
  entry: URL,
  args: readonly string[] = [],
): Effect.fn.Return<
  void,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path | Scope.Scope
> {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(entry).pipe(Effect.orDie);
  const log = yield* logOf(file);
  const fd = yield* openedLog(log);
  const handle = yield* ChildProcess.make(process.execPath, [file, ...args], {
    detached: true,
    extendEnv: true,
    stdin: "ignore",
    stdout: fd,
    stderr: fd,
  });
  yield* Effect.asVoid(handle.unref);
}, Effect.scoped);
