import { Array as Arr, Result, String as Str, pipe } from "effect";

import { BOUNDS } from "./bounds.ts";
import type { FieldName } from "./bounds.ts";
import { fieldOf } from "./field.ts";
import type { Field } from "./field.ts";

/** Parsed cron expression, with the allowed values of each field. */
export type Schedule = Readonly<Record<FieldName, Field>>;

/**
 * Separator between cron fields.
 * @hime5 fu4.cron-schedule.whitespace
 */
const WHITESPACE = /\s+/u;

/**
 * Number of fields a standard cron expression has.
 * @hime5 fu4.cron-schedule.field-count
 */
const FIELDS = 5;

/** Splits a cron expression into its non-empty fields. */
const fieldsOf = (spec: string): readonly string[] =>
  pipe(Str.split(WHITESPACE)(spec), Arr.filter(Str.isNonEmpty));

/** Parses each of the five cron fields within its bounds. */
const assemble = (fields: readonly string[]): Result.Result<Schedule, string> => {
  const [minute = "", hour = "", day = "", month = "", weekday = ""] = fields;
  return Result.all({
    minute: fieldOf(BOUNDS.minute)(minute),
    hour: fieldOf(BOUNDS.hour)(hour),
    day: fieldOf(BOUNDS.day)(day),
    month: fieldOf(BOUNDS.month)(month),
    weekday: fieldOf(BOUNDS.weekday)(weekday),
  });
};

/** Parses a five-field cron expression, rejecting empty input and @ descriptors. */
export const parseCron = (spec: string): Result.Result<Schedule, string> => {
  if (Str.isEmpty(spec)) {
    return Result.fail("empty spec string");
  }
  if (Str.startsWith("@")(spec)) {
    return Result.fail(`parser does not accept descriptors: ${spec}`);
  }
  const fields = fieldsOf(spec);
  if (fields.length !== FIELDS) {
    return Result.fail(
      `expected exactly 5 fields, found ${String(fields.length)}: [${Arr.join(fields, " ")}]`,
    );
  }
  return assemble(fields);
};
