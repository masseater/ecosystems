import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { array, constantFrom, dictionary, integer, oneof, record } from "fast-check";

import { markdownTable } from "./table.ts";

/** @hime5 quinvaro.test.table.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.table.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.table.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.table.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md";

/** @hime5 quinvaro.test.table.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.table.names */
const name = constantFrom("name", "size", "owner", "other");

/** @hime5 quinvaro.test.table.cell */
const cell = oneof(
  integer(),
  constantFrom("a", "b c", String.raw`C:\a`, "d|e", "a|b|c", String.raw`\|`, "f\ng", "h\r\ni"),
);

/** @hime5 quinvaro.test.table.cells */
const cells = dictionary(name, cell);

/** @hime5 quinvaro.test.table.escaped-cells */
const CELLS: ReadonlyMap<string | number, string> = new Map([
  [String.raw`C:\a`, String.raw`C:\a`],
  ["d|e", String.raw`d\|e`],
  ["a|b|c", String.raw`a\|b\|c`],
  [String.raw`\|`, String.raw`\\\|`],
  ["f\ng", "f g"],
  ["h\r\ni", "h i"],
]);

/** @hime5 quinvaro.test.table.rows */
type Rows = readonly Readonly<Record<string, string | number>>[];

const lineSpec = (columns: readonly string[], textOf: (column: string) => string): string => {
  let text = "|";
  for (const column of columns) {
    text += ` ${textOf(column)} |`;
  }
  return text;
};

const tableSpec = (columns: readonly string[], rows: Rows): string => {
  let text = `${lineSpec(columns, (column) => column)}\n${lineSpec(columns, () => "---")}`;
  for (const row of rows) {
    text += `\n${lineSpec(columns, (column) => CELLS.get(row[column] ?? "") ?? String(row[column] ?? ""))}`;
  }
  return text;
};

oracleProperty({
  id: "quinvaro.markdown-table",
  owns: ["src/table/table.ts#markdownTable"],
  law: {
    statement:
      "markdownTable writes a header, a rule and a line for each row, in the order of the columns, leaves the cell of a missing value empty, and keeps a cell with a bar or a line break in one cell.",
    authority: AUTHORITY,
    limits: "Evaluated on 1 to 4 columns and up to 4 rows of words and numbers.",
  },
  histories: {
    arbitrary: record({
      columns: array(name, { minLength: 1, maxLength: 4 }),
      rows: array(cells, { maxLength: 4 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ columns, rows }) => tableSpec(columns, rows),
  driver: ({ columns, rows }, observe) => {
    observe(RESULT_CHECKPOINT, markdownTable(columns)(rows));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "the table has every cell",
      observedResult(observations),
      expected,
    ) ?? pass,
});
