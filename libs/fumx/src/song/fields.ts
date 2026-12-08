import { Schema } from "effect";

/** @hime5 fumx.fields.earliest-tick */
const EARLIEST = 0;

/** @hime5 fumx.fields.ticks-schema */
export const Ticks = Schema.Int.check(Schema.isGreaterThanOrEqualTo(EARLIEST));

/** @hime5 fumx.fields.share-schema */
export const Share = Schema.Finite;

/** @hime5 fumx.fields.name-schema */
export const Name = Schema.String;

/** @hime5 fumx.fields.optional-number-schema */
export const OptionalNumber = Schema.OptionFromNullOr(Schema.Finite);

/** @hime5 fumx.fields.optional-share-schema */
export const OptionalShare = Schema.OptionFromNullOr(Share);

export const kind =
  <const Kind extends string>(name: Kind) =>
  <const Fields extends Schema.Struct.Fields>(
    fields: Fields,
  ): Schema.Struct<{ readonly kind: Schema.Literal<Kind> } & Fields> =>
    Schema.Struct({ kind: Schema.Literal(name), ...fields });
