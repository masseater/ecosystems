import { homedir } from "node:os";

import { sha256Of } from "@r_masseater/quinvaro";
import { Array as Arr, Config, Effect, Path, String as Str, pipe } from "effect";

/** @hime5 node-repo.local-state.place.cache-directory */
const CACHE_DIRECTORY = ".cache";

/** @hime5 node-repo.local-state.place.unsafe-character */
const UNSAFE_CHARACTERS = /[^\w.@+-]+/gu;

/** @hime5 node-repo.local-state.place.replacement */
const REPLACEMENT = "-";

/** @hime5 node-repo.local-state.place.unusable-names */
const UNUSABLE_NAMES: readonly string[] = ["", ".", ".."];

/** @hime5 node-repo.local-state.place.name-length */
const NAME_LENGTH = 180;

/** @hime5 node-repo.local-state.place.mark-length */
const MARK_LENGTH = 12;

/**
 * @hime5 node-repo.local-state.place.place
 * @internal
 */
export type Place = Readonly<{ name: string } & ({ owner: string } | { in: string })>;

const readableOf = (name: string): string =>
  pipe(
    name,
    Str.split(UNSAFE_CHARACTERS),
    Arr.filter(Str.isNonEmpty),
    Arr.join(REPLACEMENT),
    Str.takeRight(NAME_LENGTH),
  );

const segmentOf = (name: string): Effect.Effect<string, never, Path.Path> =>
  Effect.gen(function* segment() {
    const readable = readableOf(name);
    if (readable === name && !Arr.contains(UNUSABLE_NAMES, name)) {
      return name;
    }
    const path = yield* Path.Path;
    const { name: stem, ext } = path.parse(readable);
    const digest = yield* sha256Of(name);
    return `${stem}${REPLACEMENT}${Str.takeLeft(MARK_LENGTH)(digest)}${ext}`;
  });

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
    const name = yield* segmentOf(place.name);
    if ("in" in place) {
      return path.join(place.in, name);
    }
    const root = yield* cacheRoot;
    const owner = yield* segmentOf(place.owner);
    return path.join(root, owner, name);
  });
