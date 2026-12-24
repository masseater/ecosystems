import { Array, Match, Option, pipe } from "effect";

import { prim } from "#/rust-item/index.ts";
import type { Ty } from "#/rust-item/index.ts";

/** @hime5 tarquelo.rust-type.wide-integers */
const WIDE_INTEGERS = new Set(["i64", "u64"]);

/** @hime5 tarquelo.rust-type.specta-number */
const SPECTA_NUMBER = "specta_typescript::Number";

/** @hime5 tarquelo.rust-type.specta-unknown */
const SPECTA_UNKNOWN = "specta_typescript::Unknown";

/** @hime5 tarquelo.rust-type.single */
const SINGLE = 1;

const tupleType = (items: readonly string[]): string =>
  Match.value(items.length).pipe(
    Match.when(SINGLE, () => `(${pipe(items, Array.join(""))},)`),
    Match.orElse(() => `(${pipe(items, Array.join(", "))})`),
  );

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

/** @hime5 tarquelo.rust-type.alias-of */
export type AliasOf = (name: string) => Option.Option<Ty>;

export const takesNull =
  (aliasOf: AliasOf) =>
  (ty: Ty): boolean =>
    Match.value(ty).pipe(
      Match.tagsExhaustive({
        Optional: () => true,
        Json: () => true,
        Named: ({ name }) => pipe(aliasOf(name), Option.exists(takesNull(aliasOf))),
        Boxed: ({ of }) => takesNull(aliasOf)(of),
        Prim: () => false,
        List: () => false,
        Dictionary: () => false,
        Tuple: () => false,
      }),
    );

export const spectaType =
  (aliasOf: AliasOf) =>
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

export const within = (ty: Ty): readonly Ty[] => [
  ty,
  ...Match.value(ty).pipe(
    Match.tagsExhaustive({
      Prim: () => [],
      Json: () => [],
      Named: () => [],
      Optional: ({ of }) => within(of),
      List: ({ of }) => within(of),
      Boxed: ({ of }) => within(of),
      Dictionary: ({ key, value }) => [...within(key), ...within(value)],
      Tuple: ({ items }) => pipe(items, Array.flatMap(within)),
    }),
  ),
];
