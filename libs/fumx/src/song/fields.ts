import { Schema } from "effect";

/**
 * Smallest tick position allowed, since time in a song cannot start before its beginning.
 * @hime5 fumx.fields.earliest-tick
 */
const EARLIEST = 0;

/** Schema of a whole, non-negative position or length measured in ticks. */
export const Ticks = Schema.Int.check(Schema.isGreaterThanOrEqualTo(EARLIEST));

/** Schema of a finite fraction, such as a gate or mix amount. */
export const Share = Schema.Finite;

/** Schema of an identifier given to a track, voice or other declaration. */
export const Name = Schema.String;

/** Schema of a finite number that may be absent, encoded as null. */
export const OptionalNumber = Schema.OptionFromNullOr(Schema.Finite);

/** Schema of a fraction that may be absent, encoded as null. */
export const OptionalShare = Schema.OptionFromNullOr(Share);

/**
 * Builds a struct schema tagged with a literal discriminator, used for every variant of the song
 * data model.
 */
export const kind =
  <const Kind extends string>(name: Kind) =>
  <const Fields extends Schema.Struct.Fields>(
    fields: Fields,
  ): Schema.Struct<{ readonly kind: Schema.Literal<Kind> } & Fields> =>
    Schema.Struct({ kind: Schema.Literal(name), ...fields });
