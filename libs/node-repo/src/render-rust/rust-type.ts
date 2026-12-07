import type { Predicate } from "effect";
import { Array, Match, Option, pipe } from "effect";

import { prim } from "#/rust-item/index.ts";
import type { Ty } from "#/rust-item/index.ts";

/**
 * Rust integers wider than a JavaScript number can hold exactly, which specta refuses to export as
 * is.
 * @hime5 node-repo.rust-type.wide-integers
 */
const WIDE_INTEGERS = new Set(["i64", "u64"]);

/**
 * Specta override that exports a wide integer as a TypeScript number.
 * @hime5 node-repo.rust-type.specta-number
 */
const SPECTA_NUMBER = "specta_typescript::Number";

/**
 * Specta override that exports arbitrary JSON as TypeScript unknown.
 * @hime5 node-repo.rust-type.specta-unknown
 */
const SPECTA_UNKNOWN = "specta_typescript::Unknown";

/**
 * Length of a one-element tuple, which Rust writes with a trailing comma.
 * @hime5 node-repo.rust-type.single
 */
const SINGLE = 1;

/** Writes a Rust tuple type from its item types, adding the comma a one-element tuple needs. */
const tupleType = (items: readonly string[]): string =>
  Match.value(items.length).pipe(
    Match.when(SINGLE, () => `(${pipe(items, Array.join(""))},)`),
    Match.orElse(() => `(${pipe(items, Array.join(", "))})`),
  );

/** Writes the Rust source of a lowered type. */
export const rustType = (ty: Ty): string =>
  Match.value(ty).pipe(
    Match.tagsExhaustive({
      Prim: ({ name }) => name,
      Json: () => "serde_json::Value",
      Named: ({ name }) => name,
      Optional: ({ of }) => `Option<${rustType(of)}>`,
      List: ({ of }) => `Vec<${rustType(of)}>`,
      Dictionary: ({ key, value }) => `BTreeMap<${rustType(key)}, ${rustType(value)}>`,
      Tuple: ({ items }) => tupleType(pipe(items, Array.map(rustType))),
      Boxed: ({ of }) => `Box<${rustType(of)}>`,
    }),
  );

/**
 * Rewrites a type into the override specta needs for TypeScript export, or leaves it when none is
 * needed.
 */
export const spectaType =
  (aliasOf: (name: string) => Option.Option<Ty>) =>
  (ty: Ty): Ty =>
    Match.value(ty).pipe(
      Match.tagsExhaustive({
        Prim: ({ name }) =>
          Match.value(WIDE_INTEGERS.has(name)).pipe(
            Match.when(true, () => prim(SPECTA_NUMBER)),
            Match.orElse(() => ty),
          ),
        Json: () => prim(SPECTA_UNKNOWN),
        Named: ({ name }) =>
          pipe(
            aliasOf(name),
            Option.flatMap((target) =>
              Option.liftPredicate(
                spectaType(aliasOf)(target),
                (override) => rustType(override) !== rustType(target),
              ),
            ),
            Option.getOrElse(() => ty),
          ),
        Optional: (inner) => ({ ...inner, of: spectaType(aliasOf)(inner.of) }),
        List: (inner) => ({ ...inner, of: spectaType(aliasOf)(inner.of) }),
        Boxed: (inner) => ({ ...inner, of: spectaType(aliasOf)(inner.of) }),
        Dictionary: (inner) => ({
          ...inner,
          key: spectaType(aliasOf)(inner.key),
          value: spectaType(aliasOf)(inner.value),
        }),
        Tuple: (inner) => ({ ...inner, items: pipe(inner.items, Array.map(spectaType(aliasOf))) }),
      }),
    );

/** Tells whether a type or any type nested in it satisfies a predicate. */
export const someTy =
  (predicate: Predicate.Predicate<Ty>) =>
  (ty: Ty): boolean =>
    predicate(ty) ||
    Match.value(ty).pipe(
      Match.tagsExhaustive({
        Prim: () => false,
        Json: () => false,
        Named: () => false,
        Optional: ({ of }) => someTy(predicate)(of),
        List: ({ of }) => someTy(predicate)(of),
        Boxed: ({ of }) => someTy(predicate)(of),
        Dictionary: ({ key, value }) => someTy(predicate)(key) || someTy(predicate)(value),
        Tuple: ({ items }) => pipe(items, Array.some(someTy(predicate))),
      }),
    );
