import { Option, pipe } from "effect";

export interface SkillNameOptions {
  readonly index?: string;
  readonly names?: readonly string[];
}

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
