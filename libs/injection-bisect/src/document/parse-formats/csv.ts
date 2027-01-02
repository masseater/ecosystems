import { Array as Arr, Effect, Result, Stream, String as Str, flow, pipe } from "effect";
import { Csv } from "effect/encoding";

import type { Parser, Span, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.csv.delimiters */
const DELIMITERS = { comma: ",", tab: "\t" } as const;

type Delimiter = keyof typeof DELIMITERS;

/** @hime5 injection-bisect.csv.rows */
const ROWS = { comma: 2, tab: 1 } as const;

/** @hime5 injection-bisect.csv.columns */
const COLUMNS = 2;

/** @hime5 injection-bisect.csv.start */
const START = 0;

const readRecords = (
  text: string,
  options: Readonly<{ delimiter: Delimiter; ignoreEmptyLines: boolean }>,
): Effect.Effect<Result.Result<readonly Csv.Row[], Csv.CsvError>> =>
  Stream.make(text).pipe(
    Stream.pipeThroughChannel(
      Csv.decodeString({
        delimiter: DELIMITERS[options.delimiter],
        ignoreEmptyLines: options.ignoreEmptyLines,
      }),
    ),
    Stream.runCollect,
    Effect.result,
  );

const recordsOf = flow(readRecords, Effect.runSync);

const isTable =
  (delimiter: Delimiter) =>
  (records: readonly Csv.Row[]): boolean =>
    Arr.matchLeft(records, {
      onEmpty: () => false,
      onNonEmpty: (header, body) =>
        header.length >= COLUMNS &&
        body.length >= ROWS[delimiter] &&
        pipe(
          body,
          Arr.every((record) => record.length === header.length),
        ),
    });

const looksLikeTable =
  (delimiter: Delimiter) =>
  (text: string): boolean =>
    Result.match(recordsOf(text, { delimiter, ignoreEmptyLines: true }), {
      onFailure: () => false,
      onSuccess: isTable(delimiter),
    });

/** @hime5 injection-bisect.csv.quote */
const QUOTE = '"';

/** @hime5 injection-bisect.csv.line-end */
const LINE_END = "\r\n";

/** @hime5 injection-bisect.csv.byte-order-mark */
const BYTE_ORDER_MARK = "\uFEFF";

/** @hime5 injection-bisect.csv.one-character */
const ONE_CHARACTER = 1;

const lengthAt = (text: string, at: number, part: string): number => {
  if (Str.startsWith(part, at)(text)) {
    return part.length;
  }
  return START;
};

const writtenAs = (value: string, isQuoted: boolean): string => {
  if (isQuoted) {
    return Str.replaceAll(QUOTE, `${QUOTE}${QUOTE}`)(value);
  }
  return value;
};

const cellsIn = (text: string, values: readonly string[]): readonly Span[] => {
  const cells: Span[] = [];
  let at = lengthAt(text, START, BYTE_ORDER_MARK);
  for (const value of values) {
    const quote = lengthAt(text, at, QUOTE);
    const start = at + quote;
    const end = start + writtenAs(value, quote > START).length;
    cells.push({ start, end });
    at = end + quote;
    at += Math.max(ONE_CHARACTER, lengthAt(text, at, LINE_END));
  }
  return cells;
};

const isProseIn =
  (text: string) =>
  ({ start, end }: Span): boolean =>
    PROSE.test(pipe(text, Str.slice(start, end), Str.trim));

const fieldsOf = (text: string, delimiter: Delimiter): readonly Unit[] =>
  Result.match(recordsOf(text, { delimiter, ignoreEmptyLines: false }), {
    onFailure: (): readonly Unit[] => [{ kind: "prose", start: START, end: text.length }],
    onSuccess: (records) =>
      pipe(
        cellsIn(text, Arr.flatten(records)),
        Arr.filter(isProseIn(text)),
        Arr.map(({ start, end }): Unit => ({ kind: "prose", start, end })),
      ),
  });

/** @hime5 injection-bisect.csv.csv-parser */
export const csvParser: Parser = {
  format: "csv",
  extensions: [".csv"],
  accepts: looksLikeTable("comma"),
  unitsOf: (text) => fieldsOf(text, "comma"),
};

/** @hime5 injection-bisect.csv.tsv-parser */
export const tsvParser: Parser = {
  format: "tsv",
  extensions: [".tsv", ".tab"],
  accepts: looksLikeTable("tab"),
  unitsOf: (text) => fieldsOf(text, "tab"),
};
