import { Array as Arr, Config, Effect, Option, Schema, pipe } from "effect";

/** Base for errors raised while locating the cache directory. */
const taggedError = Schema.TaggedError;

export class CacheRootError extends taggedError<
  CacheRootError,
  { readonly brand: unique symbol }
>()("CacheRootError", { message: Schema.String }) {}

/**
 * Separates the parts of a path.
 * @hime5 node-repo.cache.separator
 */
const SEPARATOR = "/";

/**
 * Directory under the home directory where caches go when XDG_CACHE_HOME is unset.
 * @hime5 node-repo.cache.directory-name
 */
export const CACHE_DIRECTORY_NAME = ".cache";

/** Reads an environment variable that is set and not empty. */
const variable = (name: string): Effect.Effect<Option.Option<string>> =>
  Config.option(Config.NonEmptyString(name)).pipe(Effect.orElseSucceed(Option.none));

/**
 * Directory caches live under: XDG_CACHE_HOME, or the cache directory in the home directory.
 * @hime5 node-repo.cache.base-directory
 */
const baseDirectory: Effect.Effect<Option.Option<string>> = Effect.gen(function* baseDirectory() {
  const cacheHome = yield* variable("XDG_CACHE_HOME");
  const home = yield* variable("HOME");
  const profile = yield* variable("USERPROFILE");
  return pipe(
    cacheHome,
    Option.orElse(() =>
      pipe(
        Option.orElse(home, () => profile),
        Option.map((directory) => `${directory}${SEPARATOR}${CACHE_DIRECTORY_NAME}`),
      ),
    ),
  );
});

/** Finds the cache directory for a tool, failing when no home directory is known. */
export const cacheRootEffect = (
  segments: readonly string[],
): Effect.Effect<string, CacheRootError> =>
  baseDirectory.pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(CacheRootError.make({ message: "set XDG_CACHE_HOME or HOME" })),
        onSome: (base) => Effect.succeed(pipe([base, ...segments], Arr.join(SEPARATOR))),
      }),
    ),
  );
