import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Number as Num, String as Str } from "effect";
import { constantFrom, integer, oneof, record, string } from "fast-check";

import { isIsoDate } from "./date.ts";

/** @hime5 quinvaro.test.date.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.date.no-remainder */
const NO_REMAINDER = 0;

/** @hime5 quinvaro.test.date.unknown-days */
const UNKNOWN_DAYS = 0;

/** @hime5 quinvaro.test.date.start */
const START = 0;

/** @hime5 quinvaro.test.date.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.date.step */
const STEP = 1;

/** @hime5 quinvaro.test.date.month-start */
const MONTH_START = 1;

/** @hime5 quinvaro.test.date.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.date.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.date.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.date.iso-shape */
const ISO_SHAPE = /^\d{4}-\d{2}-\d{2}$/v;

/** @hime5 quinvaro.test.date.year-width */
const YEAR_WIDTH = 4;

/** @hime5 quinvaro.test.date.part-width */
const PART_WIDTH = 2;

/** @hime5 quinvaro.test.date.month-at */
const MONTH_AT = 5;

/** @hime5 quinvaro.test.date.day-at */
const DAY_AT = 8;

/** @hime5 quinvaro.test.date.long-month */
const LONG = 31;

/** @hime5 quinvaro.test.date.short-month */
const SHORT = 30;

/** @hime5 quinvaro.test.date.plain-february */
const PLAIN_FEBRUARY = 28;

/** @hime5 quinvaro.test.date.month-days */
const MONTH_DAYS: readonly number[] = [
  LONG,
  PLAIN_FEBRUARY,
  LONG,
  SHORT,
  LONG,
  SHORT,
  LONG,
  LONG,
  SHORT,
  LONG,
  SHORT,
  LONG,
];

/** @hime5 quinvaro.test.date.february */
const FEBRUARY = 2;

/** @hime5 quinvaro.test.date.leap-february */
const LEAP_FEBRUARY = 29;

/** @hime5 quinvaro.test.date.leap-every */
const LEAP_EVERY = 4;

/** @hime5 quinvaro.test.date.century */
const CENTURY = 100;

/** @hime5 quinvaro.test.date.leap-century */
const LEAP_CENTURY = 400;

/** @hime5 quinvaro.test.date.date-length */
const DATE_LENGTH = 10;

const pad = (width: number, value: number): string => Str.padStart(width, "0")(`${value}`);

/** @hime5 quinvaro.test.date.date-arb */
const dateArb = record({
  year: integer({ min: 1000, max: 9999 }),
  month: integer({ min: 0, max: 13 }),
  day: integer({ min: 0, max: 32 }),
}).map(
  ({ year, month, day }) =>
    `${pad(YEAR_WIDTH, year)}-${pad(PART_WIDTH, month)}-${pad(PART_WIDTH, day)}`,
);

/** @hime5 quinvaro.test.date.text-arb */
const textArb = oneof(
  dateArb,
  string({ maxLength: 12 }),
  constantFrom("2026-1-01", "2026-02-29T00"),
);

const isLeap = (year: number): boolean =>
  (year % LEAP_EVERY === NO_REMAINDER && year % CENTURY !== NO_REMAINDER) ||
  year % LEAP_CENTURY === NO_REMAINDER;

const daysIn = (year: number, month: number): number => {
  if (month === FEBRUARY && isLeap(year)) {
    return LEAP_FEBRUARY;
  }
  return MONTH_DAYS[month - STEP] ?? UNKNOWN_DAYS;
};

const isoSpec = (text: string): boolean => {
  if (!ISO_SHAPE.test(text)) {
    return false;
  }
  const year = Number(Str.slice(START, YEAR_WIDTH)(text));
  const month = Number(Str.slice(MONTH_AT, MONTH_AT + PART_WIDTH)(text));
  const day = Number(Str.slice(DAY_AT, DATE_LENGTH)(text));
  return Num.between(day, { minimum: MONTH_START, maximum: daysIn(year, month) });
};

oracleProperty({
  id: "quinvaro.is-iso-date",
  owns: ["src/date/date.ts#isIsoDate"],
  law: {
    statement: "isIsoDate is true exactly for YYYY-MM-DD text that names a real calendar day.",
    authority: AUTHORITY,
    limits:
      "Evaluated on years 1000 to 9999 with months 0 to 13 and days 0 to 32, short strings and near misses.",
  },
  histories: {
    arbitrary: textArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => isoSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, isIsoDate(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "isIsoDate", observedResult(observations), expected) ?? pass,
});
