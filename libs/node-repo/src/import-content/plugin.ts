import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, ManagedRuntime, Option, String as Str, pipe } from "effect";
import type { Plugin } from "vite-plus";

/** @hime5 node-repo.import-content.source */
export type Source = Readonly<{
  id: string;
  content: string;
  read: (path: string) => Effect.Effect<string, unknown>;
}>;

/** @hime5 node-repo.import-content.loaded */
export type Loaded = Readonly<{
  code: string;
  declaration: Option.Option<string>;
  watchFiles: readonly string[];
}>;

/** @hime5 node-repo.import-content.content-import */
export type ContentImport = Readonly<{
  name: string;
  extension: string;
  load: (source: Source) => Effect.Effect<Loaded>;
}>;

/** @hime5 node-repo.import-content.start */
const START = 0;

const escaped = (value: string): string =>
  pipe(value, Str.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`));

const extensionPattern = (extension: string): RegExp => new RegExp(`${escaped(extension)}$`, "iu");

const hasExtension =
  (extension: string) =>
  (id: string): boolean =>
    Str.endsWith(Str.toLowerCase(extension))(Str.toLowerCase(id));

export const declarationPathOf =
  (extension: string) =>
  (id: string): string => {
    if (hasExtension(extension)(id)) {
      return `${Str.slice(START, id.length - extension.length)(id)}.d${extension}.ts`;
    }
    return id;
  };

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

/** @hime5 node-repo.import-content.runtime */
const runtime = ManagedRuntime.make(nodeServices);

export const contentImport = ({ name, extension, load }: ContentImport): Plugin => {
  const pattern = extensionPattern(extension);
  const matchesExtension = hasExtension(extension);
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
        if (matchesExtension(id)) {
          return false;
        }
        return "";
      });
    },
  };
};
