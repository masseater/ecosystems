import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 node-repo.scan-text.text-start */
const TEXT_START = 0;

/** @hime5 node-repo.scan-text.line-break */
const LINE_BREAK = "\n";

/** @hime5 node-repo.scan-text.step */
const STEP = 1;

/** @hime5 node-repo.scan-text.table-rule */
const TABLE_RULE = "---";

/** @hime5 node-repo.scan-text.table-row */
export type TableRow = Readonly<Record<string, string | number>>;

export const lineStartAt = (text: string, offset: number): number =>
  Option.match(Str.lastIndexOf(LINE_BREAK)(Str.slice(TEXT_START, offset)(text)), {
    onNone: () => TEXT_START,
    onSome: (index) => index + LINE_BREAK.length,
  });

export const advanceWhile = (
  text: string,
  start: number,
  keep: (char: string) => boolean,
): number => {
  let at = start;
  while (at < text.length && keep(Str.charAt(text, at).pipe(Option.getOrElse(() => "")))) {
    at += STEP;
  }
  return at;
};

export const joinedLines = (lines: readonly string[], heading?: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(lines, Arr.isReadonlyArrayNonEmpty),
    Option.map((body) =>
      Str.trimEnd(Arr.join([...Arr.fromNullishOr(heading), ...body], LINE_BREAK)),
    ),
  );

const tableLine = (cells: readonly string[]): string => `| ${Arr.join(cells, " | ")} |`;

const cellsOf =
  (columns: readonly string[]) =>
  (row: TableRow): readonly string[] =>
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
    Arr.map(() => TABLE_RULE),
    tableLine,
  );

export const markdownTable =
  (columns: readonly string[]) =>
  (rows: readonly TableRow[]): string =>
    pipe(
      rows,
      Arr.map((row) => tableLine(cellsOf(columns)(row))),
      Arr.prependAll([tableLine(columns), ruleLine(columns)]),
      Arr.join(LINE_BREAK),
    );
