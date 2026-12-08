import { Option, Predicate, pipe } from "effect";

import type { RuleOptions } from "#/check-songs/index.ts";

/** A numeric rule option key and the value used when it is not configured. */
export interface NumberOption {
  readonly key: string;
  readonly fallback: number;
}

/**
 * Reads a numeric option from a rule's settings, falling back when it is absent or not a number.
 */
export const numberOption =
  ({ key, fallback }: NumberOption) =>
  (options: RuleOptions): number =>
    pipe(
      Option.fromNullishOr(options[key]),
      Option.filter(Predicate.isNumber),
      Option.getOrElse(() => fallback),
    );
