import { Array, Match, String, pipe } from "effect";

import { enumLines, variantNaming, variantsOf } from "#/render-rust/render-enum.ts";
import { camelCased, fieldLines, renameAllCamel } from "#/render-rust/render-fields.ts";
import { rustType } from "#/render-rust/rust-type.ts";
import type { Item, Struct, Tagged, Ty, Variant } from "#/rust-item/index.ts";
import { attribute, docLines, escape } from "#/rust-text.ts";

/** @hime5 node-repo.render-items.style */
export interface Style {
  readonly derive: (base: readonly string[]) => string;
  readonly specta: (ty: Ty) => Ty;
  readonly hasFloat: (name: string) => boolean;
}

/** @hime5 node-repo.render-items.comparable-derives */
const COMPARABLE = ["Debug", "Clone", "PartialEq"];

/** @hime5 node-repo.render-items.eq-derives */
const EQ = [...COMPARABLE, "Eq"];

/** @hime5 node-repo.render-items.copy-derives */
const COPY = ["Debug", "Clone", "Copy", "PartialEq", "Eq", "Hash"];

/** @hime5 node-repo.render-items.field-indent */
const FIELD = "    ";

/** @hime5 node-repo.render-items.variant-field-indent */
const VARIANT_FIELD = "        ";

const dataDerive =
  (style: Style) =>
  (name: string): string =>
    style.derive(
      Match.value(style.hasFloat(name)).pipe(
        Match.when(true, () => COMPARABLE),
        Match.orElse(() => EQ),
      ),
    );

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

/** @hime5 node-repo.render-items.laid */
interface Laid {
  readonly head: readonly string[];
  readonly name: string;
  readonly fields: readonly (readonly string[])[];
}

/** @hime5 node-repo.render-items.struct-variant-width */
const STRUCT_VARIANT_WIDTH = 35;

/** @hime5 node-repo.render-items.max-width */
const MAX_WIDTH = 100;

/** @hime5 node-repo.render-items.one-line-punctuation */
const ONE_LINE_PUNCTUATION = " {  },".length;

/** @hime5 node-repo.render-items.single-line */
const SINGLE_LINE = 1;

/** @hime5 node-repo.render-items.trailing-comma */
const TRAILING_COMMA = ",";

/** @hime5 node-repo.render-items.start */
const START = 0;

const withoutTrailingComma = (line: string): string => {
  const trimmed = String.trim(line);
  if (String.endsWith(TRAILING_COMMA)(trimmed)) {
    return String.slice(START, trimmed.length - TRAILING_COMMA.length)(trimmed);
  }
  return trimmed;
};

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

const oneLineText = ({ fields }: Laid): string =>
  pipe(
    fields,
    Array.flatMap((lines) => lines),
    Array.map(withoutTrailingComma),
    Array.join(", "),
  );

const isUnit = ({ fields }: Laid): boolean => Array.isReadonlyArrayEmpty(fields);

const fitsOneLine = (laid: Laid): boolean => {
  const text = oneLineText(laid);
  const plain = pipe(
    laid.fields,
    Array.every((lines) => lines.length === SINGLE_LINE),
  );
  const width = FIELD.length + laid.name.length + text.length + ONE_LINE_PUNCTUATION;
  return plain && text.length <= STRUCT_VARIANT_WIDTH && width <= MAX_WIDTH;
};

const isMultiLine = (laid: Laid): boolean =>
  Array.isReadonlyArrayNonEmpty(laid.head) || (!isUnit(laid) && !fitsOneLine(laid));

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
