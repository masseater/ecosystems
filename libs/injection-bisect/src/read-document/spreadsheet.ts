import { Effect, Option, Array as Arr, Record as Rec, pipe } from "effect";
import { read, utils } from "xlsx";

import type { Reader, ReadError } from "#/document/index.ts";
import { readErrorOf } from "#/document/index.ts";

import { hasStream } from "./cfb.ts";

/**
 * File extensions of legacy binary Excel workbooks, which are recognized by their compound file
 * stream.
 * @hime5 injection-bisect.spreadsheet.xls-extensions
 */
const XLS = [".xls", ".xlt"];

/**
 * File extensions of each spreadsheet format other than legacy Excel, by format.
 * @hime5 injection-bisect.spreadsheet.kinds
 */
const KINDS = {
  xlsx: [".xlsx", ".xlsm", ".xltx", ".xltm"],
  xlsb: [".xlsb"],
  ods: [".ods", ".ots", ".fods"],
  numbers: [".numbers"],
} as const;

/**
 * Stream names that mark a compound file as an Excel workbook rather than another Office document.
 * @hime5 injection-bisect.spreadsheet.workbook-streams
 */
const WORKBOOKS = new Set(["Workbook", "Book"]);

/** Reads every sheet of a workbook as CSV text so it can be checked for injected instructions. */
const csvOf = (bytes: Uint8Array): Effect.Effect<string, ReadError> =>
  Effect.try({
    try: () => {
      const { Sheets, SheetNames } = read(bytes, { type: "array" });
      return pipe(
        SheetNames,
        Arr.flatMap((name) =>
          Option.fromNullishOr(Sheets[name]).pipe(
            Option.map((sheet) => utils.sheet_to_csv(sheet)),
            Option.toArray,
          ),
        ),
        Arr.join("\n"),
      );
    },
    catch: readErrorOf,
  }).pipe(Effect.withSpan("injection-bisect.spreadsheet"));

/** Makes a document reader for a spreadsheet format and its extensions. */
const readerOf = ([format, extensions]: readonly [string, readonly string[]]): Reader => ({
  format,
  extensions,
  read: (bytes) => csvOf(bytes).pipe(Effect.map((text) => ({ text, format: "csv" }))),
});

/**
 * Readers for every spreadsheet format the detector accepts, each yielding the sheets as CSV.
 * @hime5 injection-bisect.spreadsheet.readers
 */
export const SPREADSHEET_READERS: readonly Reader[] = [
  { ...readerOf(["xls", XLS]), accepts: hasStream((name) => WORKBOOKS.has(name)) },
  ...pipe(
    Rec.toEntries(KINDS),
    Arr.map((kind) => readerOf(kind)),
  ),
];
