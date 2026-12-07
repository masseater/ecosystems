import { Array, Match, Option, Predicate, Schema, pipe } from "effect";
import type { SchemaRepresentation } from "effect";

/**
 * Identifier of the Effect Schema check that restricts a number to integers.
 * @hime5 node-repo.integer.is-int-check
 */
const IS_INT = "effect/schema/isInt";

/**
 * Lower bound of unsigned types and the no-shift step for exclusive bounds of floats.
 * @hime5 node-repo.integer.zero
 */
const ZERO = 0;

/**
 * Distance between adjacent integers, used to turn exclusive bounds into inclusive ones.
 * @hime5 node-repo.integer.step
 */
const STEP = 1;

/**
 * Largest value an unsigned 32-bit Rust integer holds.
 * @hime5 node-repo.integer.u32-max
 */
const U32_MAX = 4_294_967_295;

/**
 * Smallest value a signed 32-bit Rust integer holds.
 * @hime5 node-repo.integer.i32-min
 */
const I32_MIN = -2_147_483_648;

/**
 * Largest value a signed 32-bit Rust integer holds.
 * @hime5 node-repo.integer.i32-max
 */
const I32_MAX = 2_147_483_647;

/** Shape of the range limits a numeric schema check records, inclusive or exclusive. */
const BoundsPayload = Schema.Struct({
  minimum: Schema.optionalKey(Schema.Finite),
  maximum: Schema.optionalKey(Schema.Finite),
  exclusiveMinimum: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.Boolean])),
  exclusiveMaximum: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.Boolean])),
});

/** Decoded range limits of one numeric check. */
type Payload = typeof BoundsPayload.Type;

/** Reads range limits from a check's payload, ignoring payloads of other shapes. */
const decodePayload = Schema.decodeUnknownOption(BoundsPayload);

/**
 * Whether a number is integral and the tightest range known for it, from which the Rust type is
 * chosen.
 */
type Bounds = Readonly<{ int: boolean; min: number; max: number }>;

/** Flattens nested check groups into the individual filters they contain. */
const filters = (
  checks: readonly SchemaRepresentation.Check[],
): readonly SchemaRepresentation.Filter[] =>
  pipe(
    checks,
    Array.flatMap((check) =>
      Match.value(check).pipe(
        Match.tagsExhaustive({
          Filter: (filter) => [filter],
          FilterGroup: (group) => filters(group.checks),
        }),
      ),
    ),
  );

/** Gives the amount to move a bound inward when it is marked exclusive by a boolean flag. */
const shiftWhen =
  (step: number) =>
  (flag: number | boolean | undefined): number =>
    Match.value(flag).pipe(
      Match.when(true, () => step),
      Match.orElse(() => ZERO),
    );

/** Keeps the numeric entries among optional bound values. */
const numbers = (values: readonly (number | boolean | undefined)[]): readonly number[] =>
  pipe(values, Array.filter(Predicate.isNumber));

/** Collects the inclusive lower bounds a check implies. */
const lows =
  (step: number) =>
  (payload: Payload): readonly number[] => [
    ...pipe(
      numbers([payload.minimum]),
      Array.map((minimum) => minimum + shiftWhen(step)(payload.exclusiveMinimum)),
    ),
    ...pipe(
      numbers([payload.exclusiveMinimum]),
      Array.map((minimum) => minimum + step),
    ),
  ];

/** Collects the inclusive upper bounds a check implies. */
const highs =
  (step: number) =>
  (payload: Payload): readonly number[] => [
    ...pipe(
      numbers([payload.maximum]),
      Array.map((maximum) => maximum - shiftWhen(step)(payload.exclusiveMaximum)),
    ),
    ...pipe(
      numbers([payload.exclusiveMaximum]),
      Array.map((maximum) => maximum - step),
    ),
  ];

/** Reads the range limits recorded on a filter, if any. */
const payloadOf = (filter: SchemaRepresentation.Filter): Option.Option<Payload> =>
  pipe(
    Option.fromNullishOr(filter.representation),
    Option.flatMap(({ payload }) => decodePayload(payload)),
  );

/** Recognizes the check that makes a number an integer. */
const isIntFilter = (filter: SchemaRepresentation.Filter): boolean =>
  pipe(
    Option.fromNullishOr(filter.representation),
    Option.exists(({ id }) => id === IS_INT),
  );

/**
 * Picks the narrowest Rust numeric type that holds every value in the range, or f64 for
 * non-integers.
 */
const choose = (bounds: Bounds): string =>
  Match.value(bounds).pipe(
    Match.when(
      ({ int }) => !int,
      () => "f64",
    ),
    Match.when(
      ({ min, max }) => min >= ZERO && max <= U32_MAX,
      () => "u32",
    ),
    Match.when(
      ({ min }) => min >= ZERO,
      () => "u64",
    ),
    Match.when(
      ({ min, max }) => min >= I32_MIN && max <= I32_MAX,
      () => "i32",
    ),
    Match.orElse(() => "i64"),
  );

/** Chooses the Rust numeric type for a schema number from its integer and range checks. */
export const numberType = (checks: readonly SchemaRepresentation.Check[]): string => {
  const flat = filters(checks);
  const int = pipe(flat, Array.some(isIntFilter));
  const step = Match.value(int).pipe(
    Match.when(true, () => STEP),
    Match.orElse(() => ZERO),
  );
  const payloads = pipe(flat, Array.map(payloadOf), Array.getSomes);
  const minimums = pipe(payloads, Array.flatMap(lows(step)));
  const maximums = pipe(payloads, Array.flatMap(highs(step)));
  return choose({
    int,
    min: Math.max(Number.NEGATIVE_INFINITY, ...minimums),
    max: Math.min(Number.POSITIVE_INFINITY, ...maximums),
  });
};
