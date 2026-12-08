import {
  Array as Arr,
  Function as Fn,
  Match,
  Number as Num,
  Option,
  Order,
  Record as Rec,
  pipe,
} from "effect";

import type { Family, Measurement } from "#/bench/index.ts";
import { table } from "#/markdown.ts";
import type { Cells } from "#/markdown.ts";

/** How a tool's findings compare with ours: those both report and those only one side reports. */
export type Overlap = Readonly<{ shared: number; onlyOwn: number; onlyThis: number }>;

/** Measurement as shown in the report, with its overlap against our tool when comparable. */
export type Row = Omit<Measurement, "found"> & Readonly<{ overlap?: Overlap }>;

/**
 * Count used when our tool never reports a key the other tool does.
 * @hime5 lint-bench.report.none
 */
const NONE = 0;

/** Counts how often each finding key occurs. */
const countsOf = (keys: readonly string[]): Readonly<Record<string, number>> =>
  Rec.map(Arr.groupBy(keys, Fn.identity), (group) => group.length);

/** Matches two lists of finding keys, counting duplicates, into shared and one-sided totals. */
export const overlapOf = ({
  own,
  other,
}: Readonly<{ own: readonly string[]; other: readonly string[] }>): Overlap => {
  const theirs = countsOf(other);
  const shared = pipe(
    Rec.toEntries(countsOf(own)),
    Arr.map(([key, count]) =>
      Math.min(
        count,
        Option.getOrElse(Rec.get(theirs, key), () => NONE),
      ),
    ),
    Num.sumAll,
  );
  return { shared, onlyOwn: own.length - shared, onlyThis: other.length - shared };
};

/** Tells whether a measurement is our tool's run on the same family, corpus and key kind. */
const sameGroup =
  (measurement: Measurement) =>
  (other: Measurement): boolean =>
    other.own &&
    other.family === measurement.family &&
    other.corpus === measurement.corpus &&
    other.keys === measurement.keys;

/**
 * Adds the overlap with our tool's run to another tool's measurement when they report comparable
 * keys.
 */
const rowOf =
  (measurements: readonly Measurement[]) =>
  ({ found, ...measurement }: Measurement): Row =>
    pipe(
      Option.fromNullishOr(measurement.keys),
      Option.flatMap(() => pipe(measurements, Arr.findFirst(sameGroup({ found, ...measurement })))),
      Option.filter((own) => !measurement.own && own !== measurement),
      Option.match({
        onNone: (): Row => measurement,
        onSome: (own): Row => ({
          ...measurement,
          overlap: overlapOf({ own: own.found, other: found }),
        }),
      }),
    );

/** Turns all measurements into report rows with overlaps filled in. */
export const rowsOf = (measurements: readonly Measurement[]): readonly Row[] =>
  pipe(measurements, Arr.map(rowOf(measurements)));

/**
 * Milliseconds in a second, the threshold for showing a time in seconds.
 * @hime5 lint-bench.report.millis
 */
const MILLIS = 1000;

/**
 * Digits shown after the point for times in seconds.
 * @hime5 lint-bench.report.decimals
 */
const DECIMALS = 2;

/** Formats a duration in milliseconds as ms or s for the table. */
const timeOf = (millis: number): string =>
  Match.value(millis).pipe(
    Match.when(
      Num.isGreaterThanOrEqualTo(MILLIS),
      () => `${(millis / MILLIS).toFixed(DECIMALS)} s`,
    ),
    Match.orElse(() => `${Math.round(millis)} ms`),
  );

/** Shows the tool name, in bold when it is ours. */
const toolOf = (row: Row): string =>
  Match.value(row.own).pipe(
    Match.when(true, () => `**${row.tool}**`),
    Match.orElse(() => row.tool),
  );

/** Gives one overlap count of a row, or an empty cell when it has none. */
const overlapCell =
  (row: Row) =>
  (field: keyof Overlap): number | string =>
    pipe(
      Option.fromNullishOr(row.overlap),
      Option.map((overlap) => overlap[field]),
      Option.getOrElse(() => ""),
    );

/**
 * Headings of the benchmark table, from timing and memory to the overlap counts.
 * @hime5 lint-bench.report.columns
 */
const COLUMNS = [
  "Tool",
  "Version",
  "Cold",
  "Warm",
  "Peak RSS",
  "Findings",
  "Same as ours",
  "Only ours",
  "Only theirs",
];

/** Fills the table cells of one row. */
const cellsOf = (row: Row): Cells => ({
  Tool: toolOf(row),
  Version: row.version,
  Cold: timeOf(row.cold.mean),
  Warm: `${timeOf(row.warm.mean)} ± ${timeOf(row.warm.stddev)}`,
  "Peak RSS": `${Math.round(row.peakRssMegabytes)} MB`,
  Findings: row.findings,
  "Same as ours": overlapCell(row)("shared"),
  "Only ours": overlapCell(row)("onlyOwn"),
  "Only theirs": overlapCell(row)("onlyThis"),
});

/** Lists what each tool in a group checks, under the table. */
const scopesOf = (group: readonly Row[]): string =>
  pipe(
    group,
    Arr.map((row) => `- ${row.tool}: ${row.scope}`),
    Arr.join("\n"),
  );

/** Renders one corpus as a heading, a table sorted by warm time and the tool scopes. */
const corpusSection = (corpus: string, group: readonly Row[]): string =>
  `### ${corpus}\n\n${table(COLUMNS)(
    pipe(
      group,
      Arr.sortWith((row) => row.warm.mean, Order.Number),
      Arr.map(cellsOf),
    ),
  )}\n\n${scopesOf(group)}`;

/** Renders every corpus of one linter family into report sections. */
export const sectionOf =
  (rows: readonly Row[]) =>
  (family: Family): string =>
    pipe(
      rows,
      Arr.filter((row) => row.family === family),
      Arr.groupBy((row): string => row.corpus),
      Rec.toEntries,
      Arr.map(([corpus, group]) => corpusSection(corpus, group)),
      Arr.join("\n\n"),
    );
