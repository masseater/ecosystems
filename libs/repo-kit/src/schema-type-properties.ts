import { Array as Arr, Option, pipe } from "effect";
import type { Checker, Type } from "tsrs/sync";

/** @hime5 repo-kit.schema-type-properties */
export const SCHEMA_TYPE_PROPERTIES = ["Type", "_output"] as const;

export const schemaPropertyOf =
  (checker: Checker) =>
  (type: Type): Option.Option<Readonly<{ name: string; type: Type }>> => {
    const name = pipe(
      SCHEMA_TYPE_PROPERTIES,
      Arr.findFirst((candidate) =>
        Option.isSome(Option.fromUndefinedOr(checker.getPropertyOfType(type, candidate))),
      ),
    );
    return pipe(
      name,
      Option.flatMap((found) =>
        pipe(
          Option.fromUndefinedOr(checker.getPropertyOfType(type, found)),
          Option.map((property) => ({ name: found, type: checker.getTypeOfSymbol(property) })),
        ),
      ),
    );
  };
