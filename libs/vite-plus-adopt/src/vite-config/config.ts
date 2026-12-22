import { Array as Arr, Effect, FileSystem, Function as Fn, Option, Path, pipe } from "effect";

import { attempt } from "#/attempt.ts";
import type { ToolSection, ToolSections } from "#/config/index.ts";
import { configMissing, toolFailed } from "#/errors.ts";
import type { VpToolsError } from "#/errors.ts";

/**
 * @hime5 vite-plus-adopt.vite-config.file-services
 * @internal
 */
export type FileServices = FileSystem.FileSystem | Path.Path;

/** @hime5 vite-plus-adopt.vite-config.config-files */
const CONFIG_FILES = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];

/** @hime5 vite-plus-adopt.vite-config.loaded */
const loaded = new Map<string, Promise<ToolSections>>();

const configFileIn = Effect.fn(function* configFileIn(root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found = yield* Effect.findFirst(
    pipe(
      CONFIG_FILES,
      Arr.map((name) => path.join(root, name)),
    ),
    (file) => fs.exists(file).pipe(Effect.orElseSucceed(() => false)),
  );
  return yield* Effect.fromOption(found).pipe(
    Effect.mapError(() => configMissing(`No vite.config file in ${root}`)),
  );
});

/** @internal */
export const loadViteConfig = (
  root: string,
): Effect.Effect<ToolSections, VpToolsError, FileServices> =>
  Effect.gen(function* load() {
    const fs = yield* FileSystem.FileSystem;
    const file = yield* configFileIn(root);
    const text = yield* fs.readFileString(file).pipe(Effect.mapError(toolFailed(file)));
    const { resolveConfigFromFile } = yield* attempt(file)(() => import("vite-plus"));
    return yield* attempt(file)(() =>
      loaded.getOrInsertComputed(`${file}\0${text}`, () => resolveConfigFromFile(file)),
    );
  });

const requireSection =
  <Key extends ToolSection>(key: Key) =>
  (config: ToolSections): Effect.Effect<NonNullable<ToolSections[Key]>, VpToolsError> =>
    Effect.fromOption(Option.fromNullishOr(config[key])).pipe(
      Effect.mapError(() => configMissing(`vite.config has no "${key}" section`)),
    );

/** @hime5 vite-plus-adopt.vite-config.data-first-arity */
const DATA_FIRST_ARITY = 2;

/** @internal */
export const loadSection: {
  <Key extends ToolSection>(
    key: Key,
  ): (root: string) => Effect.Effect<NonNullable<ToolSections[Key]>, VpToolsError, FileServices>;
  <Key extends ToolSection>(
    root: string,
    key: Key,
  ): Effect.Effect<NonNullable<ToolSections[Key]>, VpToolsError, FileServices>;
} = Fn.dual(
  DATA_FIRST_ARITY,
  <Key extends ToolSection>(
    root: string,
    key: Key,
  ): Effect.Effect<NonNullable<ToolSections[Key]>, VpToolsError, FileServices> =>
    loadViteConfig(root).pipe(Effect.flatMap(requireSection(key))),
);
