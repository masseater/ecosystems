import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

/** Declared properties of an object type mapped to their value types. */
export type Props = Readonly<Record<string, ExprType>>;

/** Inferred object type with declared properties and an optional type for any other property. */
export interface ObjectType {
  readonly kind: "object";
  readonly props: Props;
  readonly mapped: Option.Option<ExprType>;
}

/** Inferred array type, marked when it comes from a * filter over an object or array. */
export interface ArrayType {
  readonly kind: "array";
  readonly elem: ExprType;
  readonly deref: boolean;
}

/** Inferred type of a workflow expression value. */
export type ExprType =
  | { readonly kind: "any" }
  | { readonly kind: "null" }
  | { readonly kind: "number" }
  | { readonly kind: "bool" }
  | { readonly kind: "string" }
  | ObjectType
  | ArrayType;

/** Renders an inferred type as text for messages. */
export type Describe = (type: ExprType) => string;

/**
 * Type of a value that could be anything, which every check accepts.
 * @hime5 fu4.expression-types.any
 */
export const ANY: ExprType = { kind: "any" };

/** Looks up the type of a property, falling back to the type of undeclared properties. */
export const propertyOf =
  (property: string) =>
  (object: ObjectType): Option.Option<ExprType> =>
    pipe(
      Rec.get(object.props, property),
      Option.orElse(() => object.mapped),
    );

/**
 * Type of the null literal.
 * @hime5 fu4.expression-types.null
 */
export const NULL: ExprType = { kind: "null" };

/**
 * Type of integer and float values.
 * @hime5 fu4.expression-types.number
 */
export const NUMBER: ExprType = { kind: "number" };

/**
 * Type of true, false and conditions.
 * @hime5 fu4.expression-types.bool
 */
export const BOOL: ExprType = { kind: "bool" };

/**
 * Type of text values.
 * @hime5 fu4.expression-types.string
 */
export const STRING: ExprType = { kind: "string" };

/**
 * Property set with no entries, the default for object types.
 * @hime5 fu4.expression-types.empty
 */
const EMPTY: Props = Rec.empty();

/** Builds an object type from declared properties and the type of any other property. */
export const objectOf =
  (props: Props) =>
  (mapped: Option.Option<ExprType>): ObjectType => ({ kind: "object", props, mapped });

/** Object type that allows only the declared properties. */
export const strict = (props: Props = EMPTY): ObjectType => objectOf(props)(Option.none());

/** Object type that allows any other property with an untyped value. */
export const loose = (props: Props = EMPTY): ObjectType => objectOf(props)(Option.some(ANY));

/** Object type whose every property has the same value type, like env or secrets. */
export const mapOf = (elem: ExprType): ObjectType => objectOf(EMPTY)(Option.some(elem));

/** Array type of the given element type. */
export const arrayOf = (elem: ExprType): ArrayType => ({ kind: "array", elem, deref: false });

/** Array type produced by a * filter, such as steps.*.outputs. */
export const filteredOf = (elem: ExprType): ArrayType => ({ kind: "array", elem, deref: true });

/** Tells whether an object type rejects properties it does not declare. */
export const isStrict = (object: ObjectType): boolean => Option.isNone(object.mapped);

/** Tells whether an object type accepts any other property with an untyped value. */
export const isLoose = (object: ObjectType): boolean =>
  Option.exists(object.mapped, (mapped) => mapped.kind === "any");

/** Lists declared property names in a stable alphabetical order for messages and merging. */
export const sortedNames = (props: Props): readonly string[] =>
  Arr.sort(Rec.keys(props), Order.String);

/** Renders an object type as its properties, as object, or as a map of its value type. */
const describeObject =
  (recurse: Describe) =>
  (object: ObjectType): string =>
    Option.match(object.mapped, {
      onNone: () =>
        `{${pipe(
          sortedNames(object.props),
          Arr.map((name) => `${name}: ${recurse(object.props[name] ?? ANY)}`),
          Arr.join("; "),
        )}}`,
      onSome: (mapped) => {
        if (mapped.kind === "any") {
          return "object";
        }
        return `{string => ${recurse(mapped)}}`;
      },
    });

/** Renders an inferred type for error messages. */
export const describe: Describe = (type) => {
  if (type.kind === "object") {
    return describeObject(describe)(type);
  }
  if (type.kind === "array") {
    return `array<${describe(type.elem)}>`;
  }
  return type.kind;
};
