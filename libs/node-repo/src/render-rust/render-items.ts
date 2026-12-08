import { Array, Match, String, pipe } from "effect";

import { enumLines, variantNaming, variantsOf } from "#/render-rust/render-enum.ts";
import { camelCased, fieldLines, renameAllCamel } from "#/render-rust/render-fields.ts";
import { rustType } from "#/render-rust/rust-type.ts";
import type { Item, Struct, Tagged, Ty, Variant } from "#/rust-item/index.ts";
import { attribute, docLines, escape } from "#/rust-text.ts";

/**
 * How items in one module are written: the derive line builder, the specta type transform and the
 * float lookup.
 */
export interface Style {
  readonly derive: (base: readonly string[]) => string;
  readonly specta: (ty: Ty) => Ty;
  readonly hasFloat: (name: string) => boolean;
}

/**
 * Traits every generated data type derives, enough for types holding floats.
 * @hime5 node-repo.render-items.comparable-derives
 */
const COMPARABLE = ["Debug", "Clone", "PartialEq"];

/**
 * Traits derived by data types without floats, adding full equality.
 * @hime5 node-repo.render-items.eq-derives
 */
const EQ = [...COMPARABLE, "Eq"];

/**
 * Traits derived by plain string enumerations, which are cheap to copy and usable as map keys.
 * @hime5 node-repo.render-items.copy-derives
 */
const COPY = ["Debug", "Clone", "Copy", "PartialEq", "Eq", "Hash"];

/**
 * Indentation of a struct field or enum variant line.
 * @hime5 node-repo.render-items.field-indent
 */
const FIELD = "    ";

/**
 * Indentation of a field inside a struct-like enum variant.
 * @hime5 node-repo.render-items.variant-field-indent
 */
const VARIANT_FIELD = "        ";

/**
 * Writes the derive line of a struct or tagged enum, leaving out Eq when the item holds a float.
 */
const dataDerive =
  (style: Style) =>
  (name: string): string =>
    style.derive(
      Match.value(style.hasFloat(name)).pipe(
        Match.when(true, () => COMPARABLE),
        Match.orElse(() => EQ),
      ),
    );

/** Writes a Rust struct with its doc, derives, serde renaming and fields. */
const struct =
  (style: Style) =>
  (item: Struct): readonly string[] => {
    const camel = camelCased(item.fields);
    const lines = fieldLines({ specta: style.specta, visibility: "pub ", indent: FIELD, camel });
    return [
      ...docLines("")(item.doc),
      dataDerive(style)(item.name),
      ...attribute({ name: "serde", parts: renameAllCamel(camel), indent: "" }),
      `pub struct ${item.name} {`,
      ...pipe(item.fields, Array.flatMap(lines)),
      "}",
    ];
  };

/**
 * One tagged-enum variant prepared for layout: its leading doc and attributes, its name and its
 * field lines.
 */
interface Laid {
  readonly head: readonly string[];
  readonly name: string;
  readonly fields: readonly (readonly string[])[];
}

/**
 * Longest field text that rustfmt keeps on one line inside a struct-like variant.
 * @hime5 node-repo.render-items.struct-variant-width
 */
const STRUCT_VARIANT_WIDTH = 35;

/**
 * Maximum line width rustfmt allows, which a one-line variant must fit.
 * @hime5 node-repo.render-items.max-width
 */
const MAX_WIDTH = 100;

/**
 * Characters of braces, spaces and comma added around a variant written on one line.
 * @hime5 node-repo.render-items.one-line-punctuation
 */
const ONE_LINE_PUNCTUATION = " {  },".length;

/**
 * Line count of a field written without attributes or doc, the only kind that can join a one-line
 * variant.
 * @hime5 node-repo.render-items.single-line
 */
const SINGLE_LINE = 1;

/**
 * Matches the comma that ends a field line, removed when fields are joined onto one line.
 * @hime5 node-repo.render-items.trailing-comma
 */
const TRAILING_COMMA = /,$/u;

/** Prepares a variant for layout, collecting its doc, serde attributes and field lines. */
const laidOut =
  (style: Style, perVariant: (value: string) => readonly string[]) =>
  ([entry, name]: readonly [Variant, string]): Laid => {
    const lines = fieldLines({
      specta: style.specta,
      visibility: "",
      indent: VARIANT_FIELD,
      camel: camelCased(entry.fields),
    });
    return {
      head: [
        ...docLines(FIELD)(entry.doc),
        ...attribute({
          name: "serde",
          parts: [...perVariant(entry.value), ...renameAllCamel(camelCased(entry.fields))],
          indent: FIELD,
        }),
      ],
      name,
      fields: pipe(entry.fields, Array.map(lines)),
    };
  };

/** Joins a variant's fields into the comma-separated text used when it fits on one line. */
const oneLineText = ({ fields }: Laid): string =>
  pipe(
    fields,
    Array.flatMap((lines) => lines),
    Array.map((line) => pipe(line, String.trim, String.replace(TRAILING_COMMA, ""))),
    Array.join(", "),
  );

/** Tells whether a variant carries no fields. */
const isUnit = ({ fields }: Laid): boolean => Array.isReadonlyArrayEmpty(fields);

/**
 * Tells whether rustfmt would keep a variant's fields on a single line, mirroring its width
 * heuristics.
 */
const fitsOneLine = (laid: Laid): boolean => {
  const text = oneLineText(laid);
  const plain = pipe(
    laid.fields,
    Array.every((lines) => lines.length === SINGLE_LINE),
  );
  const width = FIELD.length + laid.name.length + text.length + ONE_LINE_PUNCTUATION;
  return plain && text.length <= STRUCT_VARIANT_WIDTH && width <= MAX_WIDTH;
};

/**
 * Tells whether a variant must span several lines because it has attributes or its fields do not
 * fit on one.
 */
const isMultiLine = (laid: Laid): boolean =>
  Array.isReadonlyArrayNonEmpty(laid.head) || (!isUnit(laid) && !fitsOneLine(laid));

/**
 * Writes a variant as a unit, one-line or multi-line body, forcing the vertical form when the enum
 * mixes layouts.
 */
const bodyOf =
  (vertical: boolean) =>
  (laid: Laid): readonly string[] =>
    Match.value({ unit: isUnit(laid), oneLine: !vertical && fitsOneLine(laid) }).pipe(
      Match.when({ unit: true }, () => [`${FIELD}${laid.name},`]),
      Match.when({ oneLine: true }, () => [`${FIELD}${laid.name} { ${oneLineText(laid)} },`]),
      Match.orElse(() => [
        `${FIELD}${laid.name} {`,
        ...pipe(
          laid.fields,
          Array.flatMap((lines) => lines),
        ),
        `${FIELD}},`,
      ]),
    );

/**
 * Writes an internally tagged Rust enum whose variants carry the fields of each struct sharing the
 * tag.
 */
const tagged =
  (style: Style) =>
  (item: Tagged): readonly string[] => {
    const variants = variantsOf(
      pipe(
        item.variants,
        Array.map(({ value }) => value),
      ),
    );
    const naming = variantNaming(variants);
    const laid = pipe(
      item.variants,
      Array.zipWith(variants, (entry, { variant: name }) => [entry, name] as const),
      Array.map(laidOut(style, naming.perVariant)),
    );
    const vertical = pipe(laid, Array.some(isMultiLine)) && !pipe(laid, Array.every(isMultiLine));
    return [
      ...docLines("")(item.doc),
      dataDerive(style)(item.name),
      ...attribute({
        name: "serde",
        parts: [`tag = "${escape(item.tag)}"`, ...naming.renameAll],
        indent: "",
      }),
      `pub enum ${item.name} {`,
      ...pipe(
        laid,
        Array.flatMap((entry) => pipe(entry.head, Array.appendAll(bodyOf(vertical)(entry)))),
      ),
      "}",
    ];
  };

/**
 * Picks the Rust writer for each kind of item, so a module renders structs, tagged enums, string
 * enums and aliases alike.
 */
export const itemLines = (style: Style): ((item: Item) => readonly string[]) => {
  const enumeration = enumLines(style.derive(COPY));
  const structure = struct(style);
  const union = tagged(style);
  return (item) =>
    Match.value(item).pipe(
      Match.tagsExhaustive({
        Struct: structure,
        Tagged: union,
        Enumeration: enumeration,
        Alias: ({ name, doc, ty }) => [...docLines("")(doc), `pub type ${name} = ${rustType(ty)};`],
      }),
    );
};
