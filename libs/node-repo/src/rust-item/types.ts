import { Schema } from "effect";
import type { Option } from "effect";

/** Alias of the Schema tagged error constructor used to declare the lowering failure. */
const taggedError = Schema.TaggedError;

export class UnsupportedSchema extends taggedError<
  UnsupportedSchema,
  { readonly brand: unique symbol }
>()("UnsupportedSchema", { path: Schema.String, reason: Schema.String }) {}

/** Rust type written verbatim, such as a primitive like i64 or String. */
export interface Prim {
  readonly _tag: "Prim";
  readonly name: string;
}

/** Arbitrary JSON value, written as serde_json::Value. */
export interface Json {
  readonly _tag: "Json";
}

/** Reference to another generated Rust item by its name. */
export interface Named {
  readonly _tag: "Named";
  readonly name: string;
}

/** Value that may be absent, written as Option. */
export interface Optional {
  readonly _tag: "Optional";
  readonly of: Ty;
}

/** Sequence of values, written as Vec. */
export interface List {
  readonly _tag: "List";
  readonly of: Ty;
}

/** Map from keys to values, written as an ordered BTreeMap. */
export interface Dictionary {
  readonly _tag: "Dictionary";
  readonly key: Ty;
  readonly value: Ty;
}

/** Fixed sequence of differently typed values. */
export interface Tuple {
  readonly _tag: "Tuple";
  readonly items: readonly Ty[];
}

/** Value placed on the heap so a recursive type has a finite size. */
export interface Boxed {
  readonly _tag: "Boxed";
  readonly of: Ty;
}

/** Every Rust type a schema can lower to. */
export type Ty = Prim | Json | Named | Optional | List | Dictionary | Tuple | Boxed;

/**
 * A struct field with its Rust identifier, serialized key, type, doc and whether it is skipped when
 * absent.
 */
export interface Field {
  readonly rust: string;
  readonly key: string;
  readonly ty: Ty;
  readonly skipNone: boolean;
  readonly doc: Option.Option<string>;
}

/** One case of a tagged enum, with its discriminator value, doc and fields. */
export interface Variant {
  readonly value: string;
  readonly doc: Option.Option<string>;
  readonly fields: readonly Field[];
}

/** Rust struct generated from an object schema. */
export interface Struct {
  readonly _tag: "Struct";
  readonly name: string;
  readonly doc: Option.Option<string>;
  readonly fields: readonly Field[];
}

/** Unit Rust enum generated from a set of string literals. */
export interface Enumeration {
  readonly _tag: "Enumeration";
  readonly name: string;
  readonly doc: Option.Option<string>;
  readonly values: readonly string[];
}

/** Internally tagged Rust enum generated from a union of structs sharing a discriminator. */
export interface Tagged {
  readonly _tag: "Tagged";
  readonly name: string;
  readonly doc: Option.Option<string>;
  readonly tag: string;
  readonly variants: readonly Variant[];
}

/** Rust type alias for a schema that is neither a struct nor an enum. */
export interface Alias {
  readonly _tag: "Alias";
  readonly name: string;
  readonly doc: Option.Option<string>;
  readonly ty: Ty;
}

/** Every top-level Rust definition generated from a schema. */
export type Item = Struct | Enumeration | Tagged | Alias;

/** A Rust constant generated from a literal value exported next to the schemas. */
export interface Constant {
  readonly name: string;
  readonly value: string | number | boolean;
}

/** Builds a Rust type written verbatim. */
export const prim = (name: string): Ty => ({ _tag: "Prim", name });

/**
 * Arbitrary JSON value type, shared because it carries no parameters.
 * @hime5 node-repo.types.json
 */
export const json: Ty = { _tag: "Json" };

/** Builds a reference to another generated item. */
export const named = (name: string): Ty => ({ _tag: "Named", name });

/** Builds a type whose value may be absent. */
export const optional = (of: Ty): Ty => ({ _tag: "Optional", of });

/** Builds a sequence type. */
export const list = (of: Ty): Ty => ({ _tag: "List", of });

/** Builds a map type from its key and value types. */
export const dictionary = ([key, value]: readonly [Ty, Ty]): Ty => ({
  _tag: "Dictionary",
  key,
  value,
});

/** Builds a fixed sequence type from its item types. */
export const tuple = (items: readonly Ty[]): Ty => ({ _tag: "Tuple", items });

/** Builds a heap-allocated type for recursion. */
export const boxed = (of: Ty): Ty => ({ _tag: "Boxed", of });
