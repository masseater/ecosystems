import { Option } from "effect";

import type { CompatType } from "./compat-type.ts";

/** Splits a type into the members of its union, or returns it alone when it is no union. */
export const unionConstituents = (type: CompatType): readonly CompatType[] =>
  Option.liftPredicate(type, (candidate) => candidate.isUnion()).pipe(
    Option.match({ onSome: ({ types }) => types, onNone: () => [type] }),
  );
