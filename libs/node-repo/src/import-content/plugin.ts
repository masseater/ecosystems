import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, ManagedRuntime, Option, String as Str, pipe } from "effect";
import type { Plugin } from "vite-plus";

/** A file being imported: its module id, its text, and a way to read other files it refers to. */
export type Source = Readonly<{
  id: string;
  content: string;
  read: (path: string) => Effect.Effect<string, unknown>;
}>;

/**
 * Result of loading a custom-format file: the JavaScript to run, an optional TypeScript declaration
 * to write beside it, and files to watch.
 */
export type Loaded = Readonly<{
  code: string;
  declaration: Option.Option<string>;
  watchFiles: readonly string[];
}>;

/**
 * How to import one custom file format: the plugin name, the file extension, and how to load a file
 * into code.
 */
export type ContentImport = Readonly<{
  name: string;
  extension: string;
  load: (source: Source) => Effect.Effect<Loaded>;
}>;

/** Escapes regular-expression metacharacters so a literal can be matched exactly. */
const escaped = (value: string): string =>
  pipe(value, Str.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`));

/** Matches module ids that end with the extension, ignoring case. */
const extensionPattern = (extension: string): RegExp => new RegExp(`${escaped(extension)}$`, "iu");

/**
 * Path of the declaration file written beside an imported file, so TypeScript sees types for it.
 */
export const declarationPathOf =
  (extension: string) =>
  (id: string): string =>
    pipe(id, Str.replace(extensionPattern(extension), `.d${extension}.ts`));

/**
 * Writes a file only when its text differs, so unchanged declarations do not retrigger watchers.
 */
const writeIfChanged = Effect.fn("writeIfChanged")(function* writeIfChanged(
  path: string,
  code: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const current = yield* fileSystem.readFileString(path).pipe(Effect.orElseSucceed(() => ""));
  if (current !== code) {
    yield* fileSystem.writeFileString(path, code).pipe(Effect.orDie);
  }
});

/**
 * Node services runtime that the Vite plugin hooks run their file-system effects on.
 * @hime5 node-repo.import-content.runtime
 */
const runtime = ManagedRuntime.make(nodeServices);

/**
 * Vite plugin that imports files of a custom format as modules, writes their declarations and keeps
 * Vitest from caching them.
 */
export const contentImport = ({ name, extension, load }: ContentImport): Plugin => {
  const pattern = extensionPattern(extension);
  const declarationPath = declarationPathOf(extension);
  const loaded = Effect.fn("contentImport.load")(function* loadSource(id: string, content: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const result = yield* load({ id, content, read: (path) => fileSystem.readFileString(path) });
    yield* Option.match(result.declaration, {
      onNone: () => Effect.void,
      onSome: (code) => writeIfChanged(declarationPath(id), code),
    });
    return result;
  });
  return {
    name,
    transform: {
      filter: { id: pattern },
      handler(content, id): Promise<{ code: string }> {
        return runtime.runPromise(
          loaded(id, content).pipe(
            Effect.map(({ code, watchFiles }) => {
              for (const file of watchFiles) {
                this.addWatchFile(file);
              }
              return { code };
            }),
          ),
        );
      },
    },
    configureVitest: ({ defineCacheKeyGenerator }): void => {
      defineCacheKeyGenerator(({ id }) => {
        if (pattern.test(id)) {
          return false;
        }
        return "";
      });
    },
  };
};
