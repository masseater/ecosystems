import { pathToFileURL } from "node:url";

import { Array as Arr, Effect, FileSystem, Option, Path, Schema, pipe } from "effect";

import type { PluginFile } from "./plugin-file.ts";
import { moduleFiles } from "./plugin.ts";
import { pluginNameOf, staleFiles } from "./stale.ts";

/**
 * File whose presence, next to a package manifest, marks a directory as a plugin to generate.
 * @hime5 agent-effect-plugins.sync.definition-file
 */
const DEFINITION = "plugin.ts";

/**
 * Package manifest file a plugin directory must have and that supplies the plugin name and summary.
 * @hime5 agent-effect-plugins.sync.manifest-file
 */
const MANIFEST = "package.json";

/**
 * Directory names the plugin search never descends into, because they hold dependencies or version
 * control data.
 * @hime5 agent-effect-plugins.sync.skipped-directories
 */
const SKIPPED = new Set(["node_modules", ".git"]);

/** Fields read from a plugin's package manifest: its package name and optional summary. */
const PackageFieldsSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.optionalKey(Schema.String),
});

/** Parses package manifest text into the fields a generated plugin needs. */
const decodePackage = Schema.decodeUnknownEffect(Schema.fromJsonString(PackageFieldsSchema));

/** Local alias for the Schema error class factory used to declare sync failures. */
const taggedError = Schema.TaggedError;

export class PluginUnloadable extends taggedError<
  PluginUnloadable,
  { readonly brand: unique symbol }
>()("PluginUnloadable", { directory: Schema.String, reason: Schema.String }) {}

/** Plan for one plugin directory: which generated files differ from what is on disk. */
export type PluginSync = Readonly<{ directory: string; stale: readonly PluginFile[] }>;

/** Tells whether a directory holds both a plugin definition and a package manifest. */
const isDefinitionDirectory = Effect.fn("isDefinitionDirectory")(function* isDefinitionDirectory(
  directory: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const definition = yield* fs.exists(path.join(directory, DEFINITION));
  const manifest = yield* fs.exists(path.join(directory, MANIFEST));
  return definition && manifest;
});

/**
 * Lists the subdirectories of a directory worth searching, skipping dependency and version control
 * folders.
 */
const childDirectories = Effect.fn("childDirectories")(function* childDirectories(
  directory: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = yield* fs.readDirectory(directory);
  const children = yield* Effect.forEach(
    pipe(
      names,
      Arr.filter((name) => !SKIPPED.has(name)),
    ),
    (name) => {
      const child = path.join(directory, name);
      return fs.stat(child).pipe(
        Effect.map((info) => Option.liftPredicate(child, () => info.type === "Directory")),
        Effect.orElseSucceed(() => Option.none<string>()),
      );
    },
    { concurrency: 8 },
  );
  return Arr.getSomes(children);
});

/**
 * Walks a directory tree and collects every directory that defines a plugin.
 * @internal
 */
export const findPlugins = (
  directory: string,
): Effect.Effect<readonly string[], never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* findIn() {
    const here = yield* isDefinitionDirectory(directory).pipe(Effect.orElseSucceed(() => false));
    const children = yield* childDirectories(directory).pipe(
      Effect.orElseSucceed((): readonly string[] => []),
    );
    const below = yield* Effect.forEach(children, findPlugins, { concurrency: 4 });
    return [...Option.toArray(Option.liftPredicate(directory, () => here)), ...Arr.flatten(below)];
  });

/** Wraps any failure to read or import a plugin definition as an error naming that directory. */
const unloadable =
  (directory: string) =>
  (cause: unknown): PluginUnloadable =>
    PluginUnloadable.make({ directory, reason: String(cause) });

/**
 * Imports a plugin definition and renders every file it should produce, named after its unscoped
 * package.
 */
const generated = Effect.fn("generated")(function* generated(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(path.join(directory, MANIFEST));
  const fields = yield* decodePackage(text);
  const loaded = yield* Effect.tryPromise({
    try: (): Promise<unknown> => import(pathToFileURL(path.join(directory, DEFINITION)).href),
    catch: unloadable(directory),
  });
  return yield* moduleFiles(loaded, { ...fields, name: pluginNameOf(fields.name) });
});

/**
 * Compares the files a plugin definition generates with those on disk and keeps the outdated ones.
 * @internal
 */
export const planPlugin = Effect.fn("planPlugin")(function* planPlugin(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* generated(directory).pipe(Effect.mapError(unloadable(directory)));
  const current = yield* Effect.forEach(
    files,
    ({ path: file }) =>
      fs.readFileString(path.join(directory, file)).pipe(
        Effect.option,
        Effect.map((text) => [file, text] as const),
      ),
    { concurrency: 4 },
  );
  const texts = new Map(current);
  const plan: PluginSync = {
    directory,
    stale: staleFiles(files, (file) => Option.flatten(Option.fromUndefinedOr(texts.get(file)))),
  };
  return plan;
});

/**
 * Writes the outdated generated files of a plugin to disk, creating their folders.
 * @internal
 */
export const writePlugin = Effect.fn("writePlugin")(function* writePlugin({
  directory,
  stale,
}: PluginSync) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* Effect.forEach(
    stale,
    ({ path: file, text }) => {
      const target = path.join(directory, file);
      return fs
        .makeDirectory(path.dirname(target), { recursive: true })
        .pipe(Effect.andThen(fs.writeFileString(target, text)));
    },
    { concurrency: 1, discard: true },
  );
});
