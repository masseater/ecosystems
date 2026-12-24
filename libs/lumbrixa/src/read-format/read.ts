import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { Effect, FileSystem, MutableHashSet, Path, Stream, pipe } from "effect";

import type { Format, Reading } from "./format.ts";

type Source = Parameters<Format["read"]>[0];

/** @hime5 lumbrixa.read.read-files */
type ReadFiles = Readonly<{ reading: Reading; files: readonly string[] }>;

const recorded = (
  fs: FileSystem.FileSystem,
  note: (path: string) => Effect.Effect<void>,
): FileSystem.FileSystem => ({
  ...fs,
  access: (path, options) => note(path).pipe(Effect.andThen(fs.access(path, options))),
  exists: (path) => note(path).pipe(Effect.andThen(fs.exists(path))),
  readFile: (path) => note(path).pipe(Effect.andThen(fs.readFile(path))),
  readFileString: (path, encoding) =>
    note(path).pipe(Effect.andThen(fs.readFileString(path, encoding))),
  stat: (path) => note(path).pipe(Effect.andThen(fs.stat(path))),
  stream: (path, options) =>
    Stream.fromEffectDrain(note(path)).pipe(Stream.concat(fs.stream(path, options))),
});

/** @internal */
export const read = ({ read: readSource }: Format, source: Source): Effect.Effect<ReadFiles> =>
  Effect.gen(function* reading() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const files = MutableHashSet.empty<string>();
    const note = (file: string): Effect.Effect<void> =>
      Effect.sync(() => {
        pipe(files, MutableHashSet.add(path.resolve(file)));
      });
    const result = yield* readSource(source).pipe(
      Effect.provideService(FileSystem.FileSystem, recorded(fs, note)),
    );
    pipe(files, MutableHashSet.remove(path.resolve(source.path)));
    return { reading: result, files: [...files] };
  }).pipe(Effect.provide([nodeFileSystem, nodePath]));
