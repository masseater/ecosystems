import type { NotUtf8Error } from "@masseater.dev/lint-host";
import { Effect } from "effect";

import { readSong } from "#/features/read-song/@x/check-songs.ts";
import type { SongSource } from "#/features/read-song/@x/check-songs.ts";
import type { LintError } from "#/shared/lib/errors.ts";

const SEPARATOR = "/";

export interface SongFile {
  readonly file: string;
  readonly source: SongSource;
}

export type Read = (path: string) => Effect.Effect<string, LintError | NotUtf8Error>;

export interface ReadInput {
  readonly root: string;
  readonly file: string;
  readonly read: Read;
}

export const pathOf = (input: Omit<ReadInput, "read">): string =>
  `${input.root}${SEPARATOR}${input.file}`;

export const readSongFile = Effect.fn("fumx.lint.read")(function* readSongFile(input: ReadInput) {
  const source = yield* readSong({ path: pathOf(input), read: input.read });
  return { file: input.file, source } satisfies SongFile;
});
