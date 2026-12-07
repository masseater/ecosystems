import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import type { TableRow } from "mdast";
import { toString as textOf } from "mdast-util-to-string";

import { GenerateDataError } from "./errors.ts";
import { renderDocs } from "./liquid.ts";
import { bodyRows, codeAt, parseMarkdown } from "./markdown.ts";
import { SHELLS } from "./sources.ts";

/**
 * Platform cell text of a shell available on every runner operating system.
 * @hime5 fu4.generate-data.shells.every-platform
 */
const EVERY_PLATFORM = "All";

/**
 * Platform cell text of shells available on Linux and macOS runners.
 * @hime5 fu4.generate-data.shells.unix-platform
 */
const UNIX = "Linux / macOS";

/**
 * Platform cell text of shells available on Windows runners.
 * @hime5 fu4.generate-data.shells.windows-platform
 */
const WINDOWS = "Windows";

/**
 * Position of the platform column in the supported shells table.
 * @hime5 fu4.generate-data.shells.platform-column
 */
const PLATFORM_COLUMN = 0;

/**
 * Position of the shell keyword column in the supported shells table.
 * @hime5 fu4.generate-data.shells.shell-column
 */
const SHELL_COLUMN = 1;

/** One row of the supported shells table: a platform and a shell keyword usable on it. */
interface PlatformShell {
  readonly platform: string;
  readonly shell: string;
}

/** Shell keywords a run step may name, for Unix-like runners and for Windows runners. */
export interface Shells {
  readonly unix: readonly string[];
  readonly windows: readonly string[];
}

/** Reads the platform cell of a supported shells table row. */
const platformOf = (row: TableRow): Option.Option<string> =>
  pipe(
    Arr.get(row.children, PLATFORM_COLUMN),
    Option.map((cell) => Str.trim(textOf(cell))),
  );

/**
 * Lists the shell keywords usable on a platform, including those available everywhere, sorted and
 * without repeats.
 */
const supported =
  (rows: readonly PlatformShell[]) =>
  (platform: string): readonly string[] =>
    pipe(
      rows,
      Arr.filter((row) => row.platform === platform || row.platform === EVERY_PLATFORM),
      Arr.map((row) => row.shell),
      Arr.dedupe,
      Arr.sortBy(Str.Order),
    );

/**
 * Generates the shell keywords per platform from the GitHub docs table of supported shells.
 * @internal
 * @hime5 fu4.generate-data.shells.shells
 */
export const shells: Effect.Effect<Shells, GenerateDataError, HttpClient.HttpClient> = Effect.gen(
  function* shells() {
    const source = yield* renderDocs(SHELLS);
    const table = yield* pipe(
      parseMarkdown(source).children,
      Arr.findFirst((node) => node.type === "table"),
      Effect.fromOption,
      Effect.mapError(() => GenerateDataError.make({ message: "no supported shells table" })),
    );
    const rows = pipe(
      bodyRows(table),
      Arr.map((row) => Option.all({ platform: platformOf(row), shell: codeAt(SHELL_COLUMN)(row) })),
      Arr.getSomes,
    );
    return { unix: supported(rows)(UNIX), windows: supported(rows)(WINDOWS) };
  },
);
