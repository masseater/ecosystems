import { homedir } from "node:os";

import { Array as Arr, Config, Effect, Path, String as Str, pipe } from "effect";

/** @hime5 node-repo.local-state.place.cache-directory */
const CACHE_DIRECTORY = ".cache";

/** @hime5 node-repo.local-state.place.unsafe-character */
const UNSAFE_CHARACTERS = /[^\w.@+-]+/gu;

/** @hime5 node-repo.local-state.place.replacement */
const REPLACEMENT = "-";

/**
 * @hime5 node-repo.local-state.place.place
 * @internal
 */
export type Place = Readonly<{ name: string } & ({ owner: string } | { in: string })>;

const segmentOf = (name: string): string =>
  pipe(name, Str.split(UNSAFE_CHARACTERS), Arr.filter(Str.isNonEmpty), Arr.join(REPLACEMENT));

/** @hime5 node-repo.local-state.place.cache-root */
const cacheRoot = Effect.gen(function* cacheRoot() {
  const path = yield* Path.Path;
  return yield* Config.NonEmptyString("XDG_CACHE_HOME").pipe(
    Effect.orElseSucceed(() => path.join(homedir(), CACHE_DIRECTORY)),
  );
});

/** @internal */
export const placeOf = (place: Place): Effect.Effect<string, never, Path.Path> =>
  Effect.gen(function* placed() {
    const path = yield* Path.Path;
    if ("in" in place) {
      return path.join(place.in, segmentOf(place.name));
    }
    const root = yield* cacheRoot;
    return path.join(root, segmentOf(place.owner), segmentOf(place.name));
  });
