import { PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { Array as Arr, Boolean as Bool, Deferred, Effect, String as Str, pipe } from "effect";

import { contentKey } from "#/pass-records.ts";
import { RepositoryFiles } from "#/repository-files.ts";

import { installedPackages, manifestDirectoryOf, workspaceClosure } from "./inputs.ts";

/** @hime5 repo-kit.implementation.source-entry */
const SOURCE_ENTRY = "src";

/** @hime5 repo-kit.implementation.lower-layers */
const LOWER_LAYERS = ["entities", "shared"] as const;

/** @hime5 repo-kit.implementation.feature-layer */
const FEATURE_LAYER = "features";

/** @hime5 repo-kit.implementation.path-separator */
const PATH_SEPARATOR = "/";

/** @hime5 repo-kit.implementation.not-installed */
const NOT_INSTALLED: readonly string[] = [];

const walked = Effect.fn(function* walked(
  directory: string,
): Effect.fn.Return<readonly string[], never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const found = yield* files.walkDirectory(directory);
  return pipe(
    found,
    Arr.map((file) => files.join(directory, file)),
  );
});

const sliceDirectoryOf = (
  files: RepositoryFiles["Service"],
  root: string,
  moduleFile: string,
): string => {
  const source = files.join(root, SOURCE_ENTRY);
  const segments = Str.split(files.relative(source, moduleFile), PATH_SEPARATOR);
  return Arr.matchLeft(segments, {
    onEmpty: () => source,
    onNonEmpty: (first, rest) => {
      if (first !== FEATURE_LAYER) {
        return source;
      }
      return Arr.matchLeft(rest, {
        onEmpty: () => source,
        onNonEmpty: (slice, below) => {
          if (Arr.isReadonlyArrayNonEmpty(below)) {
            return files.join(source, FEATURE_LAYER, slice);
          }
          return source;
        },
      });
    },
  });
};

const bundleRootOf = (
  files: RepositoryFiles["Service"],
  root: string,
  moduleFile: string,
): string => {
  const segments = Str.split(files.relative(root, moduleFile), PATH_SEPARATOR);
  return Arr.matchLeft(segments, {
    onEmpty: () => root,
    onNonEmpty: (first, rest) => {
      if (Arr.isReadonlyArrayNonEmpty(rest)) {
        return files.join(root, first);
      }
      return root;
    },
  });
};

const sourceFiles = Effect.fn(function* sourceFiles(root: string, moduleFile: string) {
  const files = yield* RepositoryFiles;
  const source = files.join(root, SOURCE_ENTRY);
  const layers = pipe(
    LOWER_LAYERS,
    Arr.map((layer) => files.join(source, layer)),
  );
  const directories = [sliceDirectoryOf(files, root, moduleFile), ...layers];
  const nested = yield* Effect.forEach(directories, walked, { concurrency: 1 });
  return Arr.dedupe(Arr.flatten(nested));
});

const bundleParts = Effect.fn(function* bundleParts(root: string, moduleFile: string) {
  const files = yield* RepositoryFiles;
  const bundled = yield* walked(bundleRootOf(files, root, moduleFile));
  return { listed: [files.join(root, PACKAGE_JSON_FILE), ...bundled], installed: NOT_INSTALLED };
});

const linkedSources = Effect.fn(function* linkedSources(root: string) {
  const files = yield* RepositoryFiles;
  const closure = yield* workspaceClosure(root);
  const others = pipe(
    closure,
    Arr.filter((directory) => directory !== root),
  );
  const linked = yield* Effect.forEach(
    others,
    (directory) => walked(files.join(directory, SOURCE_ENTRY)),
    { concurrency: 1 },
  );
  return Arr.flatten(linked);
});

const sourceParts = Effect.fn(function* sourceParts(root: string, moduleFile: string) {
  const own = yield* sourceFiles(root, moduleFile);
  const linked = yield* linkedSources(root);
  const installed = yield* installedPackages(root, root);
  return { listed: [...own, ...linked], installed };
});

/** @internal */
export const implementationOf = Effect.fn(function* implementationOf(moduleFile: string) {
  const files = yield* RepositoryFiles;
  const root = yield* manifestDirectoryOf(moduleFile);
  const fromSource = Str.startsWith(`${files.join(root, SOURCE_ENTRY)}${PATH_SEPARATOR}`)(
    moduleFile,
  );
  const parts = yield* Bool.match(fromSource, {
    onFalse: () => bundleParts(root, moduleFile),
    onTrue: () => sourceParts(root, moduleFile),
  });
  return {
    files: pipe(
      Arr.sort(parts.listed, Str.Order),
      Arr.map((file) => [files.relative(root, file), file] as const),
    ),
    installed: parts.installed,
  };
});

/** @internal */
export const computedFingerprint = Effect.fn(function* computedFingerprint(moduleFile: string) {
  const implementation = yield* implementationOf(moduleFile);
  return yield* contentKey(implementation.installed, implementation.files);
});

/** @hime5 repo-kit.implementation.fingerprints */
const FINGERPRINTS = new Map<string, Deferred.Deferred<string>>();

export const implementationFingerprint = (
  moduleFile: string,
): Effect.Effect<string, never, RepositoryFiles> =>
  Effect.suspend(() => {
    const created = Deferred.makeUnsafe<string>();
    const running = FINGERPRINTS.getOrInsert(moduleFile, created);
    if (running !== created) {
      return Deferred.await(running);
    }
    return Deferred.into(computedFingerprint(moduleFile), created).pipe(
      Effect.andThen(Deferred.await(created)),
    );
  });
