import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { BOOL, NUMBER, STRING, loose, mapOf, strict } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import contexts from "#/presets/upstream/contexts.json" with { type: "json" };

/** Documented shape of a context property: a scalar type name or nested properties. */
type Doc = string | { readonly [key: string]: Doc };

/**
 * Upstream description of the properties of each GitHub Actions context.
 * @hime5 fu4.expression-contexts.documented
 */
const DOCUMENTED: Readonly<Record<string, Doc>> = contexts;

/**
 * Leading character of a documented key standing for any name, which makes the object a map.
 * @hime5 fu4.expression-contexts.placeholder-prefix
 */
const PLACEHOLDER = "<";

/**
 * Expression type for each scalar type name used in the upstream context description.
 * @hime5 fu4.expression-contexts.scalar-types
 */
const SCALARS: Readonly<Record<string, ExprType>> = {
  string: STRING,
  number: NUMBER,
  boolean: BOOL,
};

/**
 * Converts a documented context shape into the type the checker uses, as a scalar, map or object
 * with known properties.
 */
const typeOf = (doc: Doc): ExprType => {
  if (typeof doc === "string") {
    return Option.getOrElse(Rec.get(SCALARS, doc), () => loose());
  }
  return pipe(
    Rec.toEntries(doc),
    Arr.findFirst(([key]) => Str.startsWith(PLACEHOLDER)(key)),
    Option.match({
      onNone: () =>
        strict(
          pipe(
            Rec.toEntries(doc),
            Arr.map(([key, prop]): [string, ExprType] => [Str.toLowerCase(key), typeOf(prop)]),
            Rec.fromEntries,
          ),
        ),
      onSome: ([, elem]) => mapOf(typeOf(elem)),
    }),
  );
};

/**
 * Type of a context from its upstream description, or an empty strict object when it is not
 * described.
 */
export const documented = (name: string): ExprType =>
  pipe(Rec.get(DOCUMENTED, name), Option.match({ onNone: () => strict(), onSome: typeOf }));
