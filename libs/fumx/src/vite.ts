import { renderSegments } from "@r_masseater/node-repo/mapped-import";
import type { Mapped } from "@r_masseater/node-repo/mapped-import/mapper";
import { contentImport } from "@r_masseater/node-repo/mapped-import/vite";
import { Array as Arr, Effect, Match, Option, pipe } from "effect";
import type { Plugin } from "vite-plus";

import { songCodeOf, songModuleOf } from "#/build-song-module/index.ts";
import type { FumxConfig } from "#/check-songs/index.ts";
import { FumxLanguageMetaData } from "#generated/langium/module.ts";

declare module "vite" {
  /** Adds the fumx linter settings to the Vite config so they can live in vite.config.ts. */
  interface UserConfig {
    readonly fumx?: FumxConfig;
  }
}

/** File extension of songs, taken from the Langium grammar so the plugin and the language agree. */
const [EXTENSION] = FumxLanguageMetaData.fileExtensions;

/** Joins the parse issues of a song that failed to map into one error message. */
const failure = (mapped: Mapped): string =>
  Match.value(mapped).pipe(
    Match.discriminatorsExhaustive("status")({
      ok: () => "",
      error: ({ issues }) =>
        pipe(
          issues,
          Arr.map((issue) => issue.message),
          Arr.join("\n"),
        ),
    }),
  );

/** Type declaration text for a mapped song, absent when mapping failed. */
const declarationOf = (content: string, mapped: Mapped): Option.Option<string> =>
  Match.value(mapped).pipe(
    Match.discriminatorsExhaustive("status")({
      ok: ({ segments }) => Option.some(renderSegments({ content, segments })),
      error: () => Option.none(),
    }),
  );

/**
 * Vite plugin that imports .fumx songs as modules with editor types and rebuilds when an included
 * file changes.
 */
export const fumx = (): Plugin =>
  contentImport({
    name: "fumx",
    extension: EXTENSION,
    load: ({ id, content, read }) =>
      Effect.gen(function* load() {
        const module = yield* songModuleOf({ path: id, content, read });
        const song = yield* Option.match(module.song, {
          onNone: () => Effect.die(new Error(failure(module.mapped))),
          onSome: Effect.succeed,
        });
        return {
          code: yield* songCodeOf(song),
          declaration: declarationOf(content, module.mapped),
          watchFiles: pipe(
            module.files,
            Arr.filter((file) => file !== id),
          ),
        };
      }),
  });
