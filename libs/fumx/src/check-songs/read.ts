import type { NotUtf8Error } from "@r_masseater/lint-host";
import { Effect } from "effect";

import type { LintError } from "#/errors.ts";
import { readSong } from "#/read-song/index.ts";
import type { SongSource } from "#/read-song/index.ts";

/**
 * Path separator joining the root folder and a song's relative path.
 * @hime5 fumx.read.separator
 */
const SEPARATOR = "/";

/** A song's relative path and its parsed source. */
export interface SongFile {
  readonly file: string;
  readonly source: SongSource;
}

/** Reads a file's text, failing when it cannot be read or is not UTF-8. */
export type Read = (path: string) => Effect.Effect<string, LintError | NotUtf8Error>;

/** Root folder, song path and file reader needed to load one song. */
export interface ReadInput {
  readonly root: string;
  readonly file: string;
  readonly read: Read;
}

/** Full path of a song from the root folder and its relative path. */
export const pathOf = (input: Omit<ReadInput, "read">): string =>
  `${input.root}${SEPARATOR}${input.file}`;

/** Loads and parses one song file under a traced span. */
export const readSongFile = Effect.fn("fumx.lint.read")(function* readSongFile(input: ReadInput) {
  const source = yield* readSong({ path: pathOf(input), read: input.read });
  return { file: input.file, source } satisfies SongFile;
});
