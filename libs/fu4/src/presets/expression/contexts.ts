import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { BOOL, NUMBER, STRING, loose, mapOf, strict } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import contexts from "#/presets/upstream/contexts.json" with { type: "json" };

type Doc = string | { readonly [key: string]: Doc };

/** @hime5 fu4.expression-contexts.documented Upstream description of the properties of each GitHub Actions context. */
const DOCUMENTED: Readonly<Record<string, Doc>> = contexts;

/** @hime5 fu4.expression-contexts.placeholder-prefix Leading character of a documented key standing for any name, which makes the object a map. */
const PLACEHOLDER = "<";

/** @hime5 fu4.expression-contexts.scalar-types Expression type for each scalar type name used in the upstream context description. */
const SCALARS: Readonly<Record<string, ExprType>> = {
  string: STRING,
  number: NUMBER,
  boolean: BOOL,
};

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

export const documented = (name: string): ExprType =>
  pipe(Rec.get(DOCUMENTED, name), Option.match({ onNone: () => strict(), onSome: typeOf }));
