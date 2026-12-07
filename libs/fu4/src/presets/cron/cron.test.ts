import { Option, Result, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { intervalSeconds, parseCron } from "./index.ts";

/** Parses a cron spec that must be valid and returns the shortest time between its runs. */
const interval = (spec: string): Option.Option<number> =>
  pipe(parseCron(spec), Result.getOrThrow, intervalSeconds);

/**
 * Expected gap in seconds of a schedule that runs every fourth minute.
 * @hime5 fu4.test.cron.four-minutes
 */
const FOUR_MINUTES = 240;

/**
 * Expected gap in seconds of a schedule that runs daily at midnight.
 * @hime5 fu4.test.cron.day
 */
const DAY = 86_400;

/**
 * Expected gap in seconds of a schedule that runs once a year.
 * @hime5 fu4.test.cron.year
 */
const YEAR = 31_536_000;

test("computes the shortest interval between runs", () => {
  expect(interval("*/4 * * * *")).toStrictEqual(Option.some(FOUR_MINUTES));
  expect(interval("0 0 * * *")).toStrictEqual(Option.some(DAY));
  expect(interval("0 0 1 1 *")).toStrictEqual(Option.some(YEAR));
  expect(interval("0 0 30 2 *")).toStrictEqual(Option.none());
});

test("reports errors in the wording of robfig/cron", () => {
  expect(parseCron("0 */3 * *")).toStrictEqual(
    Result.fail("expected exactly 5 fields, found 4: [0 */3 * *]"),
  );
  expect(parseCron("61 * * * *")).toStrictEqual(
    Result.fail("end of range (61) above maximum (59): 61"),
  );
  expect(parseCron("x * * * *")).toStrictEqual(
    Result.fail('failed to parse int from x: strconv.Atoi: parsing "x": invalid syntax'),
  );
});
