import { toPosix } from "@r_masseater/quinvaro";
import { Effect, FileSystem, MutableHashSet, Path, pipe } from "effect";

/**
 * @hime5 content-modules.looked-at.looked-at
 * @internal
 */
export type LookedAt = Readonly<{
  files: ReadonlySet<string>;
  directories: ReadonlySet<string>;
  trees: ReadonlySet<string>;
}>;

/** @hime5 content-modules.looked-at.notes */
type Notes = Readonly<Record<"file" | "directory" | "tree", (path: string) => Effect.Effect<void>>>;

const resolvePath = (path: Path.Path, value: string): string => toPosix(path.resolve(value));

const noteIn =
  (path: Path.Path, noted: MutableHashSet.MutableHashSet<string>) =>
  (looked: string): Effect.Effect<void> =>
    Effect.sync(() => {
      pipe(noted, MutableHashSet.add(resolvePath(path, looked)));
    });

const recorded = (fs: FileSystem.FileSystem, note: Notes): FileSystem.FileSystem =>
  FileSystem.make({
    ...fs,
    access: (path, options) => note.file(path).pipe(Effect.andThen(fs.access(path, options))),
    lstat: (path) => note.file(path).pipe(Effect.andThen(fs.lstat(path))),
    open: (path, options) => note.file(path).pipe(Effect.andThen(fs.open(path, options))),
    readDirectory: (path, options = {}) => {
      const listed = fs.readDirectory(path, options);
      if (options.recursive === true) {
        return note.tree(path).pipe(Effect.andThen(listed));
      }
      return note.directory(path).pipe(Effect.andThen(listed));
    },
    readDirectoryEntries: (path) =>
      note.directory(path).pipe(Effect.andThen(fs.readDirectoryEntries(path))),
    readFile: (path) => note.file(path).pipe(Effect.andThen(fs.readFile(path))),
    readLink: (path) => note.file(path).pipe(Effect.andThen(fs.readLink(path))),
    realPath: (path) => note.file(path).pipe(Effect.andThen(fs.realPath(path))),
    stat: (path) => note.file(path).pipe(Effect.andThen(fs.stat(path))),
  });

/** @internal */
export const lookingAt = Effect.fn(function* lookingAt<Value, Failure>(
  source: string,
  reading: Effect.Effect<Value, Failure, FileSystem.FileSystem | Path.Path>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const [files, directories, trees] = [
    MutableHashSet.empty<string>(),
    MutableHashSet.empty<string>(),
    MutableHashSet.empty<string>(),
  ];
  const note = {
    file: noteIn(path, files),
    directory: noteIn(path, directories),
    tree: noteIn(path, trees),
  };
  const recording = recorded(fs, note);
  const value = yield* reading.pipe(Effect.provideService(FileSystem.FileSystem, recording));
  pipe(files, MutableHashSet.remove(resolvePath(path, source)));
  const lookedAt: LookedAt = {
    files: new Set(files),
    directories: new Set(directories),
    trees: new Set(trees),
  };
  return { value, lookedAt };
});
