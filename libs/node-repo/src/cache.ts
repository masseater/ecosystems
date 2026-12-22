import { Array as Arr, Config, Effect, Option, pipe } from "effect";

import { CACHE_DIRECTORY_NAME, CacheRootError } from "#/cache-root.ts";

/** @hime5 node-repo.cache.separator */
const SEPARATOR = "/";

const variable = (name: string): Effect.Effect<Option.Option<string>> =>
  Config.option(Config.NonEmptyString(name)).pipe(Effect.orElseSucceed(Option.none));

/** @hime5 node-repo.cache.base-directory */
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
