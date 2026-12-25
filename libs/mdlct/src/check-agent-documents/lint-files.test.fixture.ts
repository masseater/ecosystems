import { checkRepository } from "@r_masseater/y8";
import { Effect, FileSystem, Path, Record as Rec } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Y8Settings } from "./y8-types.ts";

const writeFiles = Effect.fn(function* writeFiles(
  root: string,
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [name, text] of Rec.toEntries(files)) {
    const file = path.join(root, name);
    yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
    yield* fileSystem.writeFileString(file, text);
  }
});

/** @internal */
export const lintFiles = Effect.fn(function* lintFiles(
  files: Readonly<Record<string, string>>,
  settings: Y8Settings,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* spawner.exitCode(ChildProcess.make("git", ["init", "-q"], { cwd: root }));
  yield* writeFiles(root, files);
  const { findings } = yield* checkRepository({
    key: "y8",
    root,
    configFiles: [],
    settings,
    arguments: [],
  });
  return findings;
}, Effect.scoped);
