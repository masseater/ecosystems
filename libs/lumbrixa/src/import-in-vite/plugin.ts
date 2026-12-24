import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { Effect, FileSystem, String as Str } from "effect";
import type { Plugin } from "vite-plus";

import { read, reported } from "#/read-format/index.ts";
import type { Format } from "#/read-format/index.ts";
import { declarationText } from "#/write-declaration/index.ts";

/** @hime5 lumbrixa.import-in-vite.start */
const START = 0;

const extensionPattern = (extension: string): RegExp =>
  new RegExp(`${RegExp.escape(extension)}$`, "iu");

const declarationPathOf = (extension: string, path: string): string =>
  `${Str.slice(START, path.length - extension.length)(path)}.d${extension}.ts`;

const writeIfChanged = Effect.fn(
  function* writeIfChanged(path: string, code: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const current = yield* fileSystem.readFileString(path).pipe(Effect.orElseSucceed(() => ""));
    if (current !== code) {
      yield* fileSystem.writeFileString(path, code).pipe(Effect.orDie);
    }
  },
  Effect.provide([nodeFileSystem]),
);

/** @hime5 lumbrixa.import-in-vite.loading */
type Loading = Readonly<{ path: string; content: string; watch: (file: string) => void }>;

const loaded = Effect.fn(function* load(format: Format, { path, content, watch }: Loading) {
  const { reading, files } = yield* read(format, { path, content });
  for (const file of files) {
    watch(file);
  }
  if (!("code" in reading)) {
    return yield* reported({ path, content }, reading.issues);
  }
  yield* writeIfChanged(
    declarationPathOf(format.extension, path),
    declarationText({ content, declaration: reading.declaration }),
  );
  return { code: reading.code };
});

/** @internal */
export const vitePlugin = (format: Format): Plugin => {
  const pattern = extensionPattern(format.extension);
  return {
    name: format.name,
    transform: {
      filter: { id: pattern },
      handler(content, id): Promise<{ code: string }> {
        return Effect.runPromise(
          loaded(format, {
            path: id,
            content,
            watch: (file) => {
              this.addWatchFile(file);
            },
          }),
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
