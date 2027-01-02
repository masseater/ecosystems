import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { SCRIPT_EXTENSION } from "@r_masseater/glossary";
import { Effect, FileSystem, String as Str } from "effect";
import type { Plugin } from "vite-plus";

import { read, reported } from "#/read-format/index.ts";
import type { Format, LookedAt } from "#/read-format/index.ts";
import { runNow } from "#/run-now.ts";
import { declarationText } from "#/write-declaration/index.ts";

import { rereadWhenFilesAppear } from "./reread.ts";

/** @hime5 content-modules.import-in-vite.start */
const START = 0;

const extensionPattern = (extension: string): RegExp =>
  new RegExp(`${RegExp.escape(extension)}$`, "iu");

const declarationPathOf = (extension: string, path: string): string => {
  const start = path.length - extension.length;
  return `${Str.slice(START, start)(path)}.d${Str.slice(start, path.length)(path)}${SCRIPT_EXTENSION.ts}`;
};

const declarationPatternOf = (extension: string): RegExp =>
  new RegExp(`${RegExp.escape(declarationPathOf(extension, extension))}$`, "iu");

const writeIfChanged = Effect.fn(
  function* writeIfChanged(path: string, code: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const current = yield* fileSystem
      .readFileString(path)
      .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")));
    if (current !== code) {
      yield* fileSystem.writeFileString(path, code);
    }
  },
  Effect.orDie,
  Effect.provide([nodeFileSystem]),
);

/** @hime5 content-modules.import-in-vite.loading */
type Loading = Readonly<{
  path: string;
  content: string;
  watch: (lookedAt: LookedAt) => void;
}>;

const loaded = Effect.fn(function* load(format: Format, { path, content, watch }: Loading) {
  const { reading, lookedAt } = yield* read(format, { path, content });
  watch(lookedAt);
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
  const declarationPattern = declarationPatternOf(format.extension);
  const lookedAtBy = new Map<string, LookedAt>();
  return {
    name: format.name,
    transform: {
      filter: { id: pattern },
      handler(content, id): Promise<{ code: string }> {
        return Effect.runPromise(
          loaded(format, {
            path: id,
            content,
            watch: (lookedAt) => {
              lookedAtBy.set(id, lookedAt);
              for (const path of [...lookedAt.files, ...lookedAt.directories, ...lookedAt.trees]) {
                this.addWatchFile(path);
              }
            },
          }),
        );
      },
    },
    configureServer: (server): void => {
      runNow(rereadWhenFilesAppear(server, lookedAtBy, (path) => declarationPattern.test(path)));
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
