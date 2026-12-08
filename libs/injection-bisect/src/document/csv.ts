import { Array as Arr, Effect, Result, Stream, String as Str, pipe } from "effect";
import { Csv } from "effect/encoding";

import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/** @hime5 injection-bisect.csv.delimiters Field separator character of each supported table format, comma for CSV and tab for TSV. */
const DELIMITERS = { comma: ",", tab: "\t" } as const;

type Delimiter = keyof typeof DELIMITERS;

/** @hime5 injection-bisect.csv.rows Fewest body rows after the header a text needs to count as a table, stricter for comma because commas are common in prose. */
const ROWS = { comma: 2, tab: 1 } as const;

/** @hime5 injection-bisect.csv.columns Fewest header columns a text needs to count as a table. */
const COLUMNS = 2;

/** @hime5 injection-bisect.csv.start Offset of the beginning of the text, used for the single prose unit when the table cannot be decoded. */
const START = 0;

const recordsOf = (
  text: string,
  options: Readonly<{ delimiter: Delimiter; ignoreEmptyLines: boolean }>,
): Result.Result<readonly Csv.Row[], Csv.CsvError> =>
  Stream.make(text).pipe(
    Stream.pipeThroughChannel(
      Csv.decodeString({
        delimiter: DELIMITERS[options.delimiter],
        ignoreEmptyLines: options.ignoreEmptyLines,
      }),
    ),
    Stream.runCollect,
    Effect.result,
    Effect.runSync,
  );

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

const fieldsOf = (text: string, delimiter: Delimiter): readonly Unit[] =>
  Result.match(recordsOf(text, { delimiter, ignoreEmptyLines: false }), {
    onFailure: (): readonly Unit[] => [{ kind: "prose", start: START, end: text.length }],
    onSuccess: (records) =>
      proseUnitsOf({ text })(
        pipe(
          records,
          Arr.flatten,
          Arr.map((value) => Str.replaceAll('"', '""')(value)),
        ),
      ),
  });

/** @hime5 injection-bisect.csv.csv-parser Recognizes comma-separated tables and splits them into one unit per field. */
export const csvParser: Parser = {
  format: "csv",
  extensions: [".csv"],
  accepts: looksLikeTable("comma"),
  unitsOf: (text) => fieldsOf(text, "comma"),
};

/** @hime5 injection-bisect.csv.tsv-parser Recognizes tab-separated tables and splits them into one unit per field. */
export const tsvParser: Parser = {
  format: "tsv",
  extensions: [".tsv", ".tab"],
  accepts: looksLikeTable("tab"),
  unitsOf: (text) => fieldsOf(text, "tab"),
};
