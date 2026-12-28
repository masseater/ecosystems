import type { Effect, FileSystem, Path } from "effect";

import type { Part } from "#/write-declaration/index.ts";

/**
 * @hime5 content-modules.format.issue
 * @internal
 */
export type Issue = Readonly<{ start: number; end: number; message: string }>;

/** @hime5 content-modules.format.source */
type Source = Readonly<{ path: string; content: string }>;

/**
 * @hime5 content-modules.format.reading
 * @internal
 */
export type Reading =
  | Readonly<{ code: string; declaration: readonly Part[]; issues?: readonly Issue[] | undefined }>
  | Readonly<{ issues: readonly Issue[] }>;

/**
 * @hime5 content-modules.format.format
 * @internal
 */
export type Format = Readonly<{
  name: string;
  extension: string;
  unreadable: string;
  read: (source: Source) => Effect.Effect<Reading, never, FileSystem.FileSystem | Path.Path>;
}>;
