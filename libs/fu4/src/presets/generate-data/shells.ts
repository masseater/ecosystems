import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import type { TableRow } from "mdast";
import { toString as textOf } from "mdast-util-to-string";

import { GenerateDataError } from "./errors.ts";
import { renderDocs } from "./liquid.ts";
import { bodyRows, codeAt, parseMarkdown } from "./markdown.ts";
import { SHELLS } from "./sources.ts";

/** @hime5 fu4.generate-data.shells.every-platform Platform cell text of a shell available on every runner operating system. */
const EVERY_PLATFORM = "All";

/** @hime5 fu4.generate-data.shells.unix-platform Platform cell text of shells available on Linux and macOS runners. */
const UNIX = "Linux / macOS";

/** @hime5 fu4.generate-data.shells.windows-platform Platform cell text of shells available on Windows runners. */
const WINDOWS = "Windows";

/** @hime5 fu4.generate-data.shells.platform-column Position of the platform column in the supported shells table. */
const PLATFORM_COLUMN = 0;

/** @hime5 fu4.generate-data.shells.shell-column Position of the shell keyword column in the supported shells table. */
const SHELL_COLUMN = 1;

interface PlatformShell {
  readonly platform: string;
  readonly shell: string;
}

export interface Shells {
  readonly unix: readonly string[];
  readonly windows: readonly string[];
}

const platformOf = (row: TableRow): Option.Option<string> =>
  pipe(
    Arr.get(row.children, PLATFORM_COLUMN),
    Option.map((cell) => Str.trim(textOf(cell))),
  );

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

/** @hime5 fu4.generate-data.shells.shells Generates the shell keywords per platform from the GitHub docs table of supported shells. @internal */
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
