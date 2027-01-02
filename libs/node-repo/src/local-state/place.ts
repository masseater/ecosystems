import { homedir } from "node:os";

import { sha256Of } from "@r_masseater/quinvaro";
import { Array as Arr, Config, Effect, Option, Path, String as Str, pipe } from "effect";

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

/** @hime5 node-repo.local-state.place.store-extension */
export const STORE_EXTENSION = ".db";

/** @hime5 node-repo.local-state.place.lock-extension */
export const LOCK_EXTENSION = ".lock";

/** @hime5 node-repo.local-state.place.log-extension */
export const LOG_EXTENSION = ".log";

/** @hime5 node-repo.local-state.place.filling-extension */
export const FILLING_EXTENSION = ".filling";

/** @hime5 node-repo.local-state.place.reserved-extensions */
const RESERVED_EXTENSIONS: readonly string[] = [
  STORE_EXTENSION,
  LOCK_EXTENSION,
  LOG_EXTENSION,
  FILLING_EXTENSION,
];

/** @hime5 node-repo.local-state.place.generated-suffix */
const GENERATED_SUFFIX = /-[0-9a-f]{12}(?:\.[^.]*)?$/u;

/** @hime5 node-repo.local-state.place.reserved-name-marker */
const RESERVED_NAME_MARKER = "\u0000";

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

const hasReservedExtension = (name: string): boolean =>
  pipe(
    RESERVED_EXTENSIONS,
    Arr.some((extension) => Str.endsWith(extension)(name)),
  );

const segmentOf = Effect.fn(function* segmentOf(
  name: string,
  internalExtension: string,
): Effect.fn.Return<string, never, Path.Path> {
  const fullName = `${name}${internalExtension}`;
  const readable = readableOf(fullName);
  const reserved = Str.isEmpty(internalExtension) && hasReservedExtension(name);
  if (
    readable === fullName &&
    !Arr.contains(UNUSABLE_NAMES, fullName) &&
    !reserved &&
    !GENERATED_SUFFIX.test(fullName)
  ) {
    return fullName;
  }
  const path = yield* Path.Path;
  const { name: stem, ext } = path.parse(readable);
  const hashInput = pipe(
    Option.liftPredicate(fullName, () => reserved),
    Option.map((reservedName) => `${reservedName}${RESERVED_NAME_MARKER}`),
    Option.getOrElse(() => fullName),
  );
  const digest = yield* sha256Of(hashInput);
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
export const placeOf = Effect.fn(function* placeOf(
  place: Place,
  internalExtension?: string,
): Effect.fn.Return<string, never, Path.Path> {
  const path = yield* Path.Path;
  const name = yield* segmentOf(place.name, internalExtension ?? "");
  if ("in" in place) {
    return path.join(place.in, name);
  }
  const root = yield* cacheRoot;
  const owner = yield* segmentOf(place.owner, "");
  return path.join(root, owner, name);
});
