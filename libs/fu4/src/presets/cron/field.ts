import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { atoi, quote } from "#/presets/text/index.ts";

import type { Bounds } from "./bounds.ts";

/** Values a cron field matches and whether it was written as a wildcard. */
export interface Field {
  readonly values: readonly number[];
  readonly star: boolean;
}

/** One range of a cron field, with its start, end, step and whether it came from a wildcard. */
interface Span {
  readonly start: number;
  readonly end: number;
  readonly star: boolean;
  readonly step: number;
}

/**
 * Value one, the default step of a range and the index of the second part of a split range.
 * @hime5 fu4.field.one
 */
const ONE = 1;

/**
 * Most parts a range may split into at a hyphen or a slash.
 * @hime5 fu4.field.pair
 */
const PAIR = 2;

/**
 * Zero, the lowest number a field accepts, the index of the first part and the step that is
 * rejected.
 * @hime5 fu4.field.none
 */
const NONE = 0;

/**
 * Largest number a cron field may hold, matching the unsigned 32-bit limit of the Go cron parser.
 * @hime5 fu4.field.uint32-max
 */
const UINT32_MAX = 4_294_967_295;

/**
 * Characters that stand for the whole range of a cron field.
 * @hime5 fu4.field.wildcards
 */
const WILDCARDS: readonly string[] = ["*", "?"];

/**
 * Parses a number in a cron field, rejecting text that is not a number, a negative number or one
 * above the 32-bit limit.
 */
const parseNumber = (expr: string): Result.Result<number, string> => {
  const parsed = atoi(expr);
  if (typeof parsed === "string") {
    return Result.fail(
      `failed to parse int from ${expr}: strconv.Atoi: parsing ${quote(expr)}: ${parsed}`,
    );
  }
  if (parsed < NONE) {
    return Result.fail(`negative number (${String(parsed)}) not allowed: ${expr}`);
  }
  if (parsed > UINT32_MAX) {
    return Result.fail(`end of range (${String(parsed)}) above maximum: ${expr}`);
  }
  return Result.succeed(parsed);
};

/**
 * Parses a number or a month or weekday name in a cron field, mapping a name to its position from
 * the field's minimum.
 */
const parseIntOrName =
  (bounds: Bounds) =>
  (expr: string): Result.Result<number, string> =>
    pipe(
      bounds.names,
      Arr.findFirstIndex((name) => name === Str.toLowerCase(expr)),
      Option.match({
        onNone: () => parseNumber(expr),
        onSome: (index) => Result.succeed(index + Number(bounds.min === ONE)),
      }),
    );

/** Rejects a range that splits into more than two parts at a hyphen or slash. */
const atMostPair = (
  parts: readonly string[],
  expr: string,
  noun: string,
): Result.Result<readonly string[], string> => {
  if (parts.length > PAIR) {
    return Result.fail(`too many ${noun}: ${expr}`);
  }
  return Result.succeed(parts);
};

/** Reads a range written as one value or as start and end separated by a hyphen. */
const explicitSpan =
  (expr: string, bounds: Bounds) =>
  (parts: readonly string[]): Result.Result<Span, string> =>
    Result.flatMap(atMostPair(parts, expr, "hyphens"), (pair) => {
      const parse = parseIntOrName(bounds);
      const head = Arr.getUnsafe(pair, NONE);
      const tail = Option.getOrElse(Arr.get(pair, ONE), () => head);
      return Result.flatMap(parse(head), (start) =>
        Result.map(parse(tail), (end) => ({ start, end, star: false, step: ONE })),
      );
    });

/** Reads the range part of a cron expression, treating a wildcard as the field's whole range. */
const spanOf =
  (expr: string, bounds: Bounds) =>
  (parts: readonly string[]): Result.Result<Span, string> => {
    if (Arr.contains(WILDCARDS, Arr.getUnsafe(parts, NONE))) {
      return Result.succeed({ start: bounds.min, end: bounds.max, star: true, step: ONE });
    }
    return explicitSpan(expr, bounds)(parts);
  };

/**
 * End of a stepped range: a lone start runs to the field's maximum, otherwise the written end is
 * kept.
 */
const endOf = (span: Span, bounds: Bounds, single: boolean): number => {
  if (single) {
    return bounds.max;
  }
  return span.end;
};

/** Applies a step after a slash to a range, keeping the wildcard mark only for a step of one. */
const withStep =
  (bounds: Bounds, single: boolean) =>
  (span: Span) =>
  (text: string): Result.Result<Span, string> =>
    Result.map(parseNumber(text), (step) => ({
      start: span.start,
      end: endOf(span, bounds, single),
      star: span.star && step <= ONE,
      step,
    }));

/** Reads one comma-separated cron expression, splitting it into the range and an optional step. */
const steppedSpan = (expr: string, bounds: Bounds): Result.Result<Span, string> =>
  Result.flatMap(atMostPair(Str.split("/")(expr), expr, "slashes"), (steps) => {
    const ranges = Str.split("-")(Arr.getUnsafe(steps, NONE));
    const step = withStep(bounds, ranges.length === ONE);
    return Result.flatMap(spanOf(expr, bounds)(ranges), (span) =>
      Option.match(Arr.get(steps, ONE), {
        onNone: () => Result.succeed(span),
        onSome: step(span),
      }),
    );
  });

/** Rejects a range outside the field's bounds, a reversed range or a zero step. */
const validated =
  (expr: string, bounds: Bounds) =>
  (span: Span): Result.Result<Span, string> => {
    if (span.start < bounds.min) {
      return Result.fail(
        `beginning of range (${String(span.start)}) below minimum (${String(bounds.min)}): ${expr}`,
      );
    }
    if (span.end > bounds.max) {
      return Result.fail(
        `end of range (${String(span.end)}) above maximum (${String(bounds.max)}): ${expr}`,
      );
    }
    if (span.start > span.end) {
      return Result.fail(
        `beginning of range (${String(span.start)}) beyond end of range (${String(span.end)}): ${expr}`,
      );
    }
    if (span.step === NONE) {
      return Result.fail(`step of range should be a positive number: ${expr}`);
    }
    return Result.succeed(span);
  };

/** Lists every value a range matches from its start to its end by its step. */
const valuesOf = (span: Span): readonly number[] => {
  const values: number[] = [];
  for (let value = span.start; value <= span.end; value += span.step) {
    values.push(value);
  }
  return values;
};

/**
 * Combines two parts of a comma-separated field into one set of values, marking it a wildcard when
 * either was.
 */
const merge = (left: Field, right: Field): Field => ({
  values: Arr.union(left.values, right.values),
  star: left.star || right.star,
});

/**
 * Parses one cron field into the values it matches, failing with the message the Go cron parser
 * gives for the first bad part.
 */
export const fieldOf =
  (bounds: Bounds) =>
  (text: string): Result.Result<Field, string> => {
    let out: Field = { values: [], star: false };
    for (const expr of pipe(Str.split(",")(text), Arr.filter(Str.isNonEmpty))) {
      const span = Result.flatMap(steppedSpan(expr, bounds), validated(expr, bounds));
      if (Result.isFailure(span)) {
        return Result.fail(span.failure);
      }
      out = merge(out, { values: valuesOf(span.success), star: span.success.star });
    }
    return Result.succeed(out);
  };
