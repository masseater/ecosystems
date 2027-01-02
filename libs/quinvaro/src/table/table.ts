import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 quinvaro.table.line-break */
const LINE_BREAK = "\n";

/** @hime5 quinvaro.table.rule */
const RULE = "---";

/** @hime5 quinvaro.table.row */
type Row = Readonly<Record<string, string | number>>;

/** @hime5 quinvaro.table.line-breaks */
const LINE_BREAKS = /\r\n|\r|\n/gu;

/** @hime5 quinvaro.table.backslashes-before-pipe */
const BACKSLASHES_BEFORE_PIPE = /\\(?=\\*\|)/gu;

const escapedCell = (cell: string): string =>
  pipe(
    cell,
    Str.replaceAll(BACKSLASHES_BEFORE_PIPE, String.raw`\\`),
    Str.replaceAll("|", String.raw`\|`),
    Str.replaceAll(LINE_BREAKS, " "),
  );

const line = (cells: readonly string[]): string =>
  `| ${pipe(cells, Arr.map(escapedCell), Arr.join(" | "))} |`;

const cellsOf =
  (columns: readonly string[]) =>
  (row: Row): readonly string[] =>
    pipe(
      columns,
      Arr.map((column) =>
        pipe(
          Rec.get(row, column),
          Option.map(String),
          Option.getOrElse(() => ""),
        ),
      ),
    );

const ruleLine = (columns: readonly string[]): string =>
  pipe(
    columns,
    Arr.map(() => RULE),
    line,
  );

export const markdownTable =
  (columns: readonly string[]) =>
  (rows: readonly Row[]): string =>
    pipe(
      rows,
      Arr.map((row) => line(cellsOf(columns)(row))),
      Arr.prependAll([line(columns), ruleLine(columns)]),
      Arr.join(LINE_BREAK),
    );
