import { Array as Arr, DateTime, Option, pipe } from "effect";

import type { Field } from "./field.ts";
import type { Schedule } from "./schedule.ts";

/**
 * Days scanned, about five years, while looking for two firing times of a schedule.
 * @hime5 fu4.cron-interval.search-days
 */
const SEARCH_DAYS = 1830;

/**
 * Hours in a day.
 * @hime5 fu4.cron-interval.hours
 */
const HOURS = 24;

/**
 * Minutes in an hour.
 * @hime5 fu4.cron-interval.minutes
 */
const MINUTES = 60;

/**
 * Seconds in a minute.
 * @hime5 fu4.cron-interval.seconds
 */
const SECONDS = 60;

/**
 * Milliseconds in a day.
 * @hime5 fu4.cron-interval.day-ms
 */
const DAY_MS = 86_400_000;

/**
 * Milliseconds in a second.
 * @hime5 fu4.cron-interval.ms
 */
const MS = 1000;

/**
 * Starting index and zero time used in the scan.
 * @hime5 fu4.cron-interval.none
 */
const NONE = 0;

/**
 * Step to the following day or index.
 * @hime5 fu4.cron-interval.next
 */
const NEXT = 1;

/**
 * Firing times needed to measure the gap between runs.
 * @hime5 fu4.cron-interval.fires
 */
const FIRES = 2;

/** Tells whether a cron field allows a value. */
const has = (field: Field, value: number): boolean => Arr.contains(field.values, value);

/** Applies cron's rule that day-of-month and day-of-week are ORed unless either is a star. */
const dayMatches = (schedule: Schedule, parts: DateTime.DateTime.PartsWithWeekday): boolean => {
  const day = has(schedule.day, parts.day);
  const weekday = has(schedule.weekday, parts.weekDay);
  if (schedule.day.star || schedule.weekday.star) {
    return day && weekday;
  }
  return day || weekday;
};

/** Tells whether a schedule can fire on a given day since the epoch. */
const isActive = (schedule: Schedule, days: number): boolean => {
  const parts = DateTime.toPartsUtc(DateTime.makeUnsafe(days * DAY_MS));
  return has(schedule.month, parts.month) && dayMatches(schedule, parts);
};

/** Lists the epoch seconds at which a schedule fires during one day. */
const firesOn = (schedule: Schedule, days: number): readonly number[] => {
  const fires: number[] = [];
  for (const hour of Arr.range(NONE, HOURS - NEXT)) {
    for (const minute of Arr.range(NONE, MINUTES - NEXT)) {
      if (has(schedule.hour, hour) && has(schedule.minute, minute)) {
        fires.push((days * DAY_MS) / MS + (hour * MINUTES + minute) * SECONDS);
      }
    }
  }
  return fires;
};

/**
 * Measures the gap between a schedule's first two runs, used to report workflows that run too
 * often.
 */
export const intervalSeconds = (schedule: Schedule): Option.Option<number> => {
  const fires: number[] = [];
  for (let days = NONE; days < SEARCH_DAYS && fires.length < FIRES; days += NEXT) {
    if (isActive(schedule, days)) {
      fires.push(
        ...pipe(
          firesOn(schedule, days),
          Arr.filter((at) => at !== NONE),
        ),
      );
    }
  }
  return Option.map(
    Option.all([Arr.get(fires, NONE), Arr.get(fires, NEXT)]),
    ([first, second]) => second - first,
  );
};
