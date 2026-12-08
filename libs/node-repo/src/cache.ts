import { Array as Arr, Config, Effect, Option, Schema, pipe } from "effect";

const taggedError = Schema.TaggedError;

export class CacheRootError extends taggedError<
  CacheRootError,
  { readonly brand: unique symbol }
>()("CacheRootError", { message: Schema.String }) {}

/** @hime5 node-repo.cache.separator Separates the parts of a path. */
const SEPARATOR = "/";

/** @hime5 node-repo.cache.directory-name Directory under the home directory where caches go when XDG_CACHE_HOME is unset. */
export const CACHE_DIRECTORY_NAME = ".cache";

const variable = (name: string): Effect.Effect<Option.Option<string>> =>
  Config.option(Config.NonEmptyString(name)).pipe(Effect.orElseSucceed(Option.none));

/** @hime5 node-repo.cache.base-directory Directory caches live under: XDG_CACHE_HOME, or the cache directory in the home directory. */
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
