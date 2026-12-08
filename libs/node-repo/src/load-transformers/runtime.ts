import { Effect, FileSystem, Hash, Path, Schema } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { ModelServerError } from "#/model-server/index.ts";

import runtimeLock from "./runtime-lock.json" with { type: "json" };
import runtimeManifest from "./runtime-manifest.json" with { type: "json" };

/**
 * Name of the file written last into an installed runtime, whose presence shows the install
 * finished.
 * @hime5 node-repo.load-transformers-runtime.ready-marker
 */
const READY_MARKER = ".ready";

/**
 * Exit code of an npm install that succeeded.
 * @hime5 node-repo.load-transformers-runtime.success
 */
const SUCCESS = 0;

/**
 * Radix used to write the lockfile hash into the runtime directory name.
 * @hime5 node-repo.load-transformers-runtime.hex
 */
const HEX = 16;

/**
 * Platform services needed to install the transformers runtime: files, paths and child processes.
 * @internal
 */
export type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner;
/**
 * Ways installing the transformers runtime can fail.
 * @internal
 */
export type Failure = ModelServerError | PlatformError.PlatformError | Schema.SchemaError;

/** Encodes JSON data as text for the manifest and lockfile of the runtime. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

/**
 * Command that installs the pinned runtime packages from the lockfile without running their
 * scripts.
 */
const npmCi = (directory: string): ChildProcess.Command =>
  ChildProcess.make("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: directory,
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });

/** Recreates a staging directory holding only the runtime's package.json and package-lock.json. */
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

/** Installs the runtime into a staging directory and marks it ready once npm succeeds. */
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

/**
 * Cache directory of the runtime, named after the lockfile hash so a changed lockfile gets a fresh
 * install.
 */
const runtimeDirectory = Effect.fnUntraced(function* runtimeDirectory(cache: string) {
  const path = yield* Path.Path;
  const lock = yield* encodeJson(runtimeLock);
  return path.join(cache, "runtime", Hash.string(lock).toString(HEX));
});

/**
 * Installs the runtime beside its directory and then moves it into place, so a half-finished
 * install never looks ready.
 */
const installInto = Effect.fnUntraced(function* installInto(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const staging = `${directory}.staging-${globalThis.process.pid}`;
  yield* install(staging);
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* fs.rename(staging, directory);
});

/**
 * Returns the directory of the transformers runtime in the cache, installing it first when no
 * finished install is there.
 * @internal
 */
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
