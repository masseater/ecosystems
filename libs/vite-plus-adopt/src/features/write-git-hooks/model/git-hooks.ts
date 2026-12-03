import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";
import type { PlatformError } from "effect";

const HOOKS_DIRECTORY = ".vite-hooks";
const ATTRIBUTES = ".gitattributes";
const LFS_FILTER = /filter=lfs/u;
const INSTALL = "vp install";

interface GitHook {
  readonly name: string;
  readonly install: string;
  readonly lfs: boolean;
}

const GIT_HOOKS: readonly GitHook[] = [
  { name: "post-checkout", install: `[ "$3" = 0 ] || ${INSTALL}`, lfs: true },
  { name: "post-merge", install: INSTALL, lfs: true },
  { name: "post-rewrite", install: INSTALL, lfs: false },
];

/** @internal */
export const hookScript = (hook: GitHook, usesLfs: boolean): string =>
  pipe(
    [
      ...pipe(
        Option.liftPredicate(`git lfs ${hook.name} "$@"`, () => hook.lfs && usesLfs),
        Option.toArray,
      ),
      hook.install,
    ],
    Arr.join("\n"),
    Str.concat("\n"),
  );

const readIfPresent = (
  fs: FileSystem.FileSystem,
  file: string,
): Effect.Effect<Option.Option<string>, PlatformError.PlatformError> =>
  fs
    .exists(file)
    .pipe(
      Effect.flatMap((present) =>
        present ? fs.readFileString(file).pipe(Effect.map(Option.some)) : Effect.succeedNone,
      ),
    );

/** @internal */
export const writeGitHooks = (
  root: string,
): Effect.Effect<number, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* write() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.join(root, HOOKS_DIRECTORY);
    if (!(yield* fs.exists(directory))) {
      return 0;
    }
    const attributes = yield* readIfPresent(fs, path.join(root, ATTRIBUTES));
    const usesLfs = Option.exists(attributes, (text) => LFS_FILTER.test(text));
    const written = yield* Effect.forEach(GIT_HOOKS, (hook) =>
      Effect.gen(function* one() {
        const file = path.join(directory, hook.name);
        const script = hookScript(hook, usesLfs);
        const current = yield* readIfPresent(fs, file);
        if (Option.contains(current, script)) {
          return false;
        }
        yield* fs.writeFileString(file, script);
        yield* fs.chmod(file, 0o755);
        return true;
      }),
    );
    return Arr.filter(written, Boolean).length;
  });

/** @internal */
export { GIT_HOOKS };
