import { Array as Arr, Boolean as Bool, Deferred, Effect, String as Str, pipe } from "effect";

import { contentKey } from "#/pass-records.ts";
import { RepositoryFiles } from "#/repository-files.ts";

import { installedPackages, manifestDirectoryOf, workspaceClosure } from "./inputs.ts";

/** @hime5 repo-kit.implementation.manifest-entry */
const MANIFEST_ENTRY = "package.json";

/** @hime5 repo-kit.implementation.source-entry */
const SOURCE_ENTRY = "src";

/** @hime5 repo-kit.implementation.lower-layers */
const LOWER_LAYERS = ["entities", "shared"] as const;

/** @hime5 repo-kit.implementation.path-separator */
const PATH_SEPARATOR = "/";

/** @hime5 repo-kit.implementation.not-installed */
const NOT_INSTALLED: readonly string[] = [];

const walked = (directory: string): Effect.Effect<readonly string[], never, RepositoryFiles> =>
  Effect.gen(function* walkFrom() {
    const files = yield* RepositoryFiles;
    const found = yield* files.walkDirectory(directory);
    return pipe(
      found,
      Arr.map((file) => files.join(directory, file)),
    );
  });

const sourceFiles = Effect.fn(function* sourceFiles(root: string, moduleDirectory: string) {
  const files = yield* RepositoryFiles;
  const source = files.join(root, SOURCE_ENTRY);
  const layers = pipe(
    LOWER_LAYERS,
    Arr.map((layer) => files.join(source, layer)),
  );
  const nested = yield* Effect.forEach([files.dirname(moduleDirectory), ...layers], walked, {
    concurrency: 1,
  });
  return Arr.flatten(nested);
});

const bundleParts = Effect.fn(function* bundleParts(root: string, moduleDirectory: string) {
  const files = yield* RepositoryFiles;
  const bundled = yield* walked(moduleDirectory);
  return { listed: [files.join(root, MANIFEST_ENTRY), ...bundled], installed: NOT_INSTALLED };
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

const sourceParts = Effect.fn(function* sourceParts(root: string, moduleDirectory: string) {
  const own = yield* sourceFiles(root, moduleDirectory);
  const linked = yield* linkedSources(root);
  const installed = yield* installedPackages(root, root);
  return { listed: [...own, ...linked], installed };
});

/** @internal */
export const implementationOf = Effect.fn(function* implementationOf(moduleFile: string) {
  const files = yield* RepositoryFiles;
  const root = yield* manifestDirectoryOf(moduleFile);
  const moduleDirectory = files.dirname(moduleFile);
  const fromSource = Str.startsWith(`${files.join(root, SOURCE_ENTRY)}${PATH_SEPARATOR}`)(
    moduleDirectory,
  );
  const parts = yield* Bool.match(fromSource, {
    onFalse: () => bundleParts(root, moduleDirectory),
    onTrue: () => sourceParts(root, moduleDirectory),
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
