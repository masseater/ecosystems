import { Array as Arr, Option, Record as Rec, pipe } from "effect";

/** One row of a benchmark report table, keyed by column heading. */
export type Cells = Readonly<Record<string, string | number>>;

/** Joins cell texts into one pipe-delimited Markdown table row. */
const line = (cells: readonly string[]): string => `| ${Arr.join(cells, " | ")} |`;

/** Reads a column's value from a row as text, leaving the cell empty when the row lacks it. */
const cellOf =
  (row: Cells) =>
  (column: string): string =>
    pipe(
      Rec.get(row, column),
      Option.map(String),
      Option.getOrElse(() => ""),
    );

/** Dash run that fills one cell of the separator row under a Markdown table heading. */
const rule = (): string => "---";

/** Prints one report row as a Markdown table line in the given column order. */
const rowLine =
  (columns: readonly string[]) =>
  (row: Cells): string =>
    pipe(columns, Arr.map(cellOf(row)), line);

/** Prints the separator line between a Markdown table's heading and its body. */
const ruleLine = (columns: readonly string[]): string => pipe(columns, Arr.map(rule), line);

/** Prints benchmark rows as a Markdown table with a heading, separator and one line per row. */
export const table =
  (columns: readonly string[]) =>
  (rows: readonly Cells[]): string =>
    pipe(
      rows,
      Arr.map(rowLine(columns)),
      Arr.prependAll([line(columns), ruleLine(columns)]),
      Arr.join("\n"),
    );
