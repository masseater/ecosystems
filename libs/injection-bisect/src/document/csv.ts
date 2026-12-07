import { Array as Arr, Effect, Result, Stream, String as Str, pipe } from "effect";
import { Csv } from "effect/encoding";

import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/**
 * Field separator character of each supported table format, comma for CSV and tab for TSV.
 * @hime5 injection-bisect.csv.delimiters
 */
const DELIMITERS = { comma: ",", tab: "\t" } as const;

/** Name of a supported table format, used to pick its separator and minimum row count. */
type Delimiter = keyof typeof DELIMITERS;

/**
 * Fewest body rows after the header a text needs to count as a table, stricter for comma because
 * commas are common in prose.
 * @hime5 injection-bisect.csv.rows
 */
const ROWS = { comma: 2, tab: 1 } as const;

/**
 * Fewest header columns a text needs to count as a table.
 * @hime5 injection-bisect.csv.columns
 */
const COLUMNS = 2;

/**
 * Offset of the beginning of the text, used for the single prose unit when the table cannot be
 * decoded.
 * @hime5 injection-bisect.csv.start
 */
const START = 0;

/**
 * Decodes delimited text into rows with Effect's CSV decoder, returning a failure instead of
 * throwing.
 */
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

/**
 * Accepts decoded rows only when a header with enough columns is followed by enough rows of the
 * same width.
 */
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

/** Accepts text that decodes into a consistent table, skipping empty lines. */
const looksLikeTable =
  (delimiter: Delimiter) =>
  (text: string): boolean =>
    Result.match(recordsOf(text, { delimiter, ignoreEmptyLines: true }), {
      onFailure: () => false,
      onSuccess: isTable(delimiter),
    });

/**
 * Locates every field of a table in the source as a prose unit, or treats the whole text as prose
 * when it does not decode.
 */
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

/**
 * Recognizes comma-separated tables and splits them into one unit per field.
 * @hime5 injection-bisect.csv.csv-parser
 */
export const csvParser: Parser = {
  format: "csv",
  extensions: [".csv"],
  accepts: looksLikeTable("comma"),
  unitsOf: (text) => fieldsOf(text, "comma"),
};

/**
 * Recognizes tab-separated tables and splits them into one unit per field.
 * @hime5 injection-bisect.csv.tsv-parser
 */
export const tsvParser: Parser = {
  format: "tsv",
  extensions: [".tsv", ".tab"],
  accepts: looksLikeTable("tab"),
  unitsOf: (text) => fieldsOf(text, "tab"),
};
