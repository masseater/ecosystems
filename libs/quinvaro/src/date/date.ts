import { DateTime, Option, pipe } from "effect";

/** @hime5 quinvaro.date.iso-date-length */
const ISO_DATE_LENGTH = 10;

export const isIsoDate = (text: string): boolean =>
  text.length === ISO_DATE_LENGTH &&
  pipe(DateTime.make(text), Option.map(DateTime.formatIsoDateUtc), Option.contains(text));
