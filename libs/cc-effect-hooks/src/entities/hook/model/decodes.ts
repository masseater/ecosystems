import type { Schema } from "effect";

type DeepReadonly<Value> = Value extends readonly (infer Item)[]
  ? readonly DeepReadonly<Item>[]
  : Value extends object
    ? { readonly [Key in keyof Value]: DeepReadonly<Value[Key]> }
    : Value;

export type Decodes<Shape> = Schema.Top & { readonly Type: DeepReadonly<Shape> };
