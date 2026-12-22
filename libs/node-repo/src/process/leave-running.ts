import { Effect, FileSystem, Path, Schema, String as Str } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";

import { placeOf } from "#/local-state/index.ts";

/** @hime5 node-repo.process.leave-running.owner */
const OWNER = "node-repo";

/** @hime5 node-repo.process.leave-running.log-extension */
const LOG_EXTENSION = ".log";

/** @hime5 node-repo.process.leave-running.log-name-length */
const LOG_NAME_LENGTH = 200;

const logOf = (file: string): Effect.Effect<string, never, Path.Path> =>
  placeOf({ owner: OWNER, name: `${Str.takeRight(LOG_NAME_LENGTH)(file)}${LOG_EXTENSION}` });

const descriptorOf = Schema.decodeUnknownEffect(Schema.Struct({ fd: Schema.Int }));

/** @stability experimental */
export const leaveRunning = (
  entry: URL,
  args: readonly string[] = [],
): Effect.Effect<
  void,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* leave() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(entry).pipe(Effect.orDie);
    const log = yield* logOf(file);
    yield* fs.makeDirectory(path.dirname(log), { recursive: true });
    const opened = yield* fs.open(log, { flag: "w" });
    const { fd } = yield* descriptorOf(opened).pipe(Effect.orDie);
    const handle = yield* ChildProcess.make(process.execPath, [file, ...args], {
      detached: true,
      extendEnv: true,
      stdin: "ignore",
      stdout: fd,
      stderr: fd,
    });
    yield* Effect.asVoid(handle.unref);
  }).pipe(Effect.scoped);
