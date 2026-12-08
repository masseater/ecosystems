import { pathToFileURL } from "node:url";

import { Array as Arr, Effect, FileSystem, Option, Path, Schema, pipe } from "effect";

import type { PluginFile } from "./plugin-file.ts";
import { moduleFiles } from "./plugin.ts";
import { pluginNameOf, staleFiles } from "./stale.ts";

/** @hime5 agent-effect-plugins.sync.definition-file File whose presence, next to a package manifest, marks a directory as a plugin to generate. */
const DEFINITION = "plugin.ts";

/** @hime5 agent-effect-plugins.sync.manifest-file Package manifest file a plugin directory must have and that supplies the plugin name, its summary and, unless the package is private, its version. */
const MANIFEST = "package.json";

/** @hime5 agent-effect-plugins.sync.skipped-directories Directory names the plugin search never descends into, because they hold dependencies or version control data. */
const SKIPPED = new Set(["node_modules", ".git"]);

const PackageFieldsSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.optionalKey(Schema.String),
  version: Schema.optionalKey(Schema.String),
  private: Schema.optionalKey(Schema.Boolean),
});

const decodePackage = Schema.decodeUnknownEffect(Schema.fromJsonString(PackageFieldsSchema));

const taggedError = Schema.TaggedError;

export class PluginUnloadable extends taggedError<
  PluginUnloadable,
  { readonly brand: unique symbol }
>()("PluginUnloadable", { directory: Schema.String, reason: Schema.String }) {}

export type PluginSync = Readonly<{ directory: string; stale: readonly PluginFile[] }>;

const isDefinitionDirectory = Effect.fn("isDefinitionDirectory")(function* isDefinitionDirectory(
  directory: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const definition = yield* fs.exists(path.join(directory, DEFINITION));
  const manifest = yield* fs.exists(path.join(directory, MANIFEST));
  return definition && manifest;
});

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

/** @internal */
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

const unloadable =
  (directory: string) =>
  (cause: unknown): PluginUnloadable =>
    PluginUnloadable.make({ directory, reason: String(cause) });

const generated = Effect.fn("generated")(function* generated(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(path.join(directory, MANIFEST));
  const { private: unpublished, version, ...fields } = yield* decodePackage(text);
  const loaded = yield* Effect.tryPromise({
    try: (): Promise<unknown> => import(pathToFileURL(path.join(directory, DEFINITION)).href),
    catch: unloadable(directory),
  });
  const published = pipe(
    Option.fromUndefinedOr(version),
    Option.filter(() => unpublished !== true),
    Option.match({ onNone: () => ({}), onSome: (shipped) => ({ version: shipped }) }),
  );
  return yield* moduleFiles(loaded, { ...fields, ...published, name: pluginNameOf(fields.name) });
});

/** @internal */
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

/** @internal */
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
