import { Effect, FileSystem, Hash, Path, Schema } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { ModelServerError } from "#/model-server/index.ts";

import runtimeLock from "./runtime-lock.json" with { type: "json" };
import runtimeManifest from "./runtime-manifest.json" with { type: "json" };

/** @hime5 node-repo.load-transformers-runtime.ready-marker Name of the file written last into an installed runtime, whose presence shows the install finished. */
const READY_MARKER = ".ready";

/** @hime5 node-repo.load-transformers-runtime.success Exit code of an npm install that succeeded. */
const SUCCESS = 0;

/** @hime5 node-repo.load-transformers-runtime.hex Radix used to write the lockfile hash into the runtime directory name. */
const HEX = 16;

/** @internal */
export type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner;
/** @internal */
export type Failure = ModelServerError | PlatformError.PlatformError | Schema.SchemaError;

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

const npmCi = (directory: string): ChildProcess.Command =>
  ChildProcess.make("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: directory,
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });

const writeManifests = Effect.fnUntraced(function* writeManifests(staging: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manifest = yield* encodeJson(runtimeManifest);
  const lock = yield* encodeJson(runtimeLock);
  yield* fs.remove(staging, { recursive: true, force: true });
  yield* fs.makeDirectory(staging, { recursive: true });
  yield* fs.writeFileString(path.join(staging, "package.json"), manifest);
  yield* fs.writeFileString(path.join(staging, "package-lock.json"), lock);
});

const install = Effect.fnUntraced(function* install(
  staging: string,
): Effect.fn.Return<void, Failure, Services> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* writeManifests(staging);
  yield* spawner.exitCode(npmCi(staging)).pipe(
    Effect.filterOrFail(
      (code) => code === SUCCESS,
      (code) => ModelServerError.make({ message: `npm ci exited with ${code} in ${staging}` }),
    ),
  );
  yield* fs.writeFileString(path.join(staging, READY_MARKER), "");
});

const runtimeDirectory = Effect.fnUntraced(function* runtimeDirectory(cache: string) {
  const path = yield* Path.Path;
  const lock = yield* encodeJson(runtimeLock);
  return path.join(cache, "runtime", Hash.string(lock).toString(HEX));
});

const installInto = Effect.fnUntraced(function* installInto(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const staging = `${directory}.staging-${globalThis.process.pid}`;
  yield* install(staging);
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* fs.rename(staging, directory);
});

/** @internal */
export const ensureRuntime = Effect.fnUntraced(function* ensureRuntime(
  cache: string,
): Effect.fn.Return<string, Failure, Services> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* runtimeDirectory(cache);
  const ready = yield* fs.exists(path.join(directory, READY_MARKER));
  if (!ready) {
    yield* installInto(directory);
  }
  return directory;
});
