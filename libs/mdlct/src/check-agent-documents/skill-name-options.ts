import { Option, pipe } from "effect";

/**
 * Settings for the rule against naming skills in documents: an index skill that may be named and
 * extra known names.
 */
export interface SkillNameOptions {
  readonly index?: string;
  readonly names?: readonly string[];
}

/**
 * Turns those settings into rule options, allowing the index skill to be named when one is given.
 */
export const skillNameOptions = ({
  index,
  names = [],
}: SkillNameOptions): Readonly<Record<string, unknown>> => ({
  names,
  allow: Option.toArray(Option.fromNullishOr(index)),
  ...pipe(
    Option.fromNullishOr(index),
    Option.match({
      onNone: (): Readonly<Record<string, unknown>> => ({}),
      onSome: (value): Readonly<Record<string, unknown>> => ({ index: value }),
    }),
  ),
});
