import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { Array as Arr, Deferred, Effect, String as Str } from "effect";

import { RepositoryFiles } from "./repository-files.ts";

/** @hime5 repo-kit.shared-listings.key-separator */
const KEY_SEPARATOR = "\0";

/** @hime5 repo-kit.shared-listings.dependency-segment */
const DEPENDENCY_SEGMENT = `/${NODE_MODULES_DIRECTORY}/`;

/** @hime5 repo-kit.shared-listings.listings */
interface Listings {
  readonly shared: (
    key: readonly string[],
    list: Effect.Effect<readonly string[]>,
  ) => Effect.Effect<readonly string[]>;
  readonly forget: (file: string) => void;
}

const listingsOf = (): Listings => {
  const held = new Map<string, Deferred.Deferred<readonly string[]>>();
  return {
    shared: (key, list) =>
      Effect.suspend(() => {
        const created = Deferred.makeUnsafe<readonly string[]>();
        const running = held.getOrInsert(Arr.join(key, KEY_SEPARATOR), created);
        if (running !== created) {
          return Deferred.await(running);
        }
        return Deferred.into(list, created).pipe(Effect.andThen(Deferred.await(created)));
      }),
    forget: (file): void => {
      if (!Str.includes(DEPENDENCY_SEGMENT)(file)) {
        held.clear();
      }
    },
  };
};

const forgetting =
  (listings: Listings) =>
  (file: string, written: Effect.Effect<void>): Effect.Effect<void> =>
    written.pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          listings.forget(file);
        }),
      ),
    );

const sharingFiles = (
  files: RepositoryFiles["Service"],
  listings: Listings,
): RepositoryFiles["Service"] => {
  const { shared } = listings;
  const forget = forgetting(listings);
  return RepositoryFiles.of({
    ...files,
    listedFiles: (root) => shared(["listed", root], files.listedFiles(root)),
    ownedFiles: (root) => shared(["owned", root], files.ownedFiles(root)),
    generatedFiles: (root) => shared(["generated", root], files.generatedFiles(root)),
    linkedFiles: (root) => shared(["linked", root], files.linkedFiles(root)),
    matchingFiles: (root, pathspecs) =>
      shared(["matching", root, ...pathspecs], files.matchingFiles(root, pathspecs)),
    trackedFiles: (root, pathspecs) =>
      shared(["tracked", root, ...pathspecs], files.trackedFiles(root, pathspecs)),
    writeFile: (file, text) => forget(file, files.writeFile(file, text)),
    removeFile: (file) => forget(file, files.removeFile(file)),
  });
};

export const withSharedListings = Effect.fn(function* withSharedListings<
  Value,
  Failure,
  Requirements,
>(
  effect: Effect.Effect<Value, Failure, Requirements>,
): Effect.fn.Return<Value, Failure, Requirements | RepositoryFiles> {
  const files = yield* RepositoryFiles;
  return yield* Effect.provideService(effect, RepositoryFiles, sharingFiles(files, listingsOf()));
});
