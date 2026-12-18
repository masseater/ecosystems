import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Record as Rec,
  Schema,
} from "effect";
import type { resolveConfigFromFile } from "vite-plus";

const taggedError = Schema.TaggedError;

export class ViteConfigError extends taggedError<
  ViteConfigError,
  { readonly brand: unique symbol }
>()("ViteConfigError", {
  file: Schema.String,
  message: Schema.String,
  cause: Schema.Unknown,
}) {}

const isViteConfigError = Schema.is(ViteConfigError);

/** @hime5 node-repo.resolved-vite-config.config-files */
export const CONFIG_FILES = [
  "vite.config.ts",
  "vite.config.mts",
  "vite.config.js",
  "vite.config.mjs",
] as const;

export type ResolvedViteConfig = Awaited<ReturnType<typeof resolveConfigFromFile>>;

declare global {
  var masseaterResolvedViteConfigs: Map<string, Promise<ResolvedViteConfig>> | undefined;
}

/** @hime5 node-repo.resolved-vite-config.vite-config-services */
const viteConfigServices = Layer.mergeAll(nodeFileSystem, nodePath);

const sharedResolutions = (): Map<string, Promise<ResolvedViteConfig>> => {
  globalThis.masseaterResolvedViteConfigs ??= new Map<string, Promise<ResolvedViteConfig>>();
  return globalThis.masseaterResolvedViteConfigs;
};

const loadViteConfig = (file: string): Effect.Effect<ResolvedViteConfig, ViteConfigError> =>
  Effect.tryPromise({
    try: () => import("vite-plus"),
    catch: (cause) => ViteConfigError.make({ file, message: "could not load vite-plus", cause }),
  }).pipe(
    Effect.flatMap(({ resolveConfigFromFile: resolve }) =>
      Effect.tryPromise({
        try: () => resolve(file),
        catch: (cause) => ViteConfigError.make({ file, message: `could not load ${file}`, cause }),
      }),
    ),
  );

const cachedResolution = (file: string, text: string): Promise<ResolvedViteConfig> => {
  const cache = sharedResolutions();
  const key = `${file}\0${text}`;
  return cache.getOrInsertComputed(key, () =>
    Effect.runPromise(
      loadViteConfig(file).pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            cache.delete(key);
          }),
        ),
      ),
    ),
  );
};

/** @stability experimental */
export const findViteConfigFile = (
  root: string,
): Effect.Effect<Option.Option<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* findConfig() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    for (const name of CONFIG_FILES) {
      const candidate = path.join(root, name);
      if (yield* fileSystem.exists(candidate).pipe(Effect.orElseSucceed(() => false))) {
        return Option.some(candidate);
      }
    }
    return Option.none();
  });

const asViteConfigError =
  (file: string) =>
  (cause: unknown): ViteConfigError => {
    if (isViteConfigError(cause)) {
      return cause;
    }
    return ViteConfigError.make({ file, message: `could not load ${file}`, cause });
  };

/** @stability experimental */
export const resolvedViteConfigEffect = (
  file: string,
): Effect.Effect<ResolvedViteConfig, ViteConfigError, FileSystem.FileSystem> =>
  Effect.gen(function* resolve() {
    const fileSystem = yield* FileSystem.FileSystem;
    const text = yield* fileSystem
      .readFileString(file)
      .pipe(
        Effect.mapError((cause) =>
          ViteConfigError.make({ file, message: `could not read ${file}`, cause }),
        ),
      );
    return yield* Effect.tryPromise({
      try: () => cachedResolution(file, text),
      catch: asViteConfigError(file),
    });
  });

/** @stability experimental */
export const resolvedViteConfigIn = (
  root: string,
): Effect.Effect<
  Option.Option<ResolvedViteConfig>,
  ViteConfigError,
  FileSystem.FileSystem | Path.Path
> =>
  findViteConfigFile(root).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeed(Option.none<ResolvedViteConfig>()),
        onSome: (file) => resolvedViteConfigEffect(file).pipe(Effect.asSome),
      }),
    ),
  );

export const resolvedViteConfig = (file: string): Promise<ResolvedViteConfig> =>
  Effect.runPromise(resolvedViteConfigEffect(file).pipe(Effect.provide(viteConfigServices)));

/** @hime5 node-repo.resolved-vite-config.task-graph */
export type TaskGraph = Readonly<{
  tasks: Readonly<Record<string, Readonly<{ package: string; name: string }>>>;
}>;

export const hasTask =
  (graph: TaskGraph) =>
  (directory: string, name: string): boolean =>
    Arr.some(Rec.values(graph.tasks), (task) => task.package === directory && task.name === name);
