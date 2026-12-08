import type { NotUtf8Error } from "@r_masseater/lint-host";
import { Effect } from "effect";

import type { LintError } from "#/errors.ts";
import { readSong } from "#/read-song/index.ts";
import type { SongSource } from "#/read-song/index.ts";

/** @hime5 fumx.read.separator */
const SEPARATOR = "/";

/** @hime5 fumx.read.song-file */
export interface SongFile {
  readonly file: string;
  readonly source: SongSource;
}

/** @hime5 fumx.read.read */
export type Read = (path: string) => Effect.Effect<string, LintError | NotUtf8Error>;

/** @hime5 fumx.read.read-input */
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
