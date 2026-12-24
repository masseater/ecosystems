import { Array, Boolean, Option, Predicate, pipe } from "effect";

import { rustType } from "#/render-rust/rust-type.ts";
import { plainIdentifier, serdeCamelField } from "#/rust-item/index.ts";
import type { Field, Ty } from "#/rust-item/index.ts";

import { attribute, docLines, escape, when } from "./rust-text.ts";

/** @hime5 tarquelo.render-fields.field-style */
export interface FieldStyle {
  readonly specta: (field: Field) => Option.Option<Ty>;
  readonly keepsNull: (field: Field) => boolean;
  readonly visibility: string;
  readonly indent: string;
  readonly camel: boolean;
}

/** @hime5 tarquelo.render-fields.present */
const PRESENT = "present";

/** @hime5 tarquelo.render-fields.present-lines */
export const PRESENT_LINES: readonly string[] = [
  `fn ${PRESENT}<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>`,
  "where",
  "    D: serde::Deserializer<'de>,",
  "    T: Deserialize<'de>,",
  "{",
  "    T::deserialize(deserializer).map(Some)",
  "}",
];

export const camelCased = (fields: readonly Field[]): boolean =>
  pipe(
    fields,
    Array.some(({ rust, key }) => plainIdentifier(rust) !== key),
  );

const serdeParts =
  (style: FieldStyle) =>
  (field: Field): readonly string[] => {
    const plain = plainIdentifier(field.rust);
    const expected = Boolean.match(style.camel, {
      onTrue: () => serdeCamelField(plain),
      onFalse: () => plain,
    });
    return [
      ...when(expected !== field.key)(() => [`rename = "${escape(field.key)}"`]),
      ...when(style.keepsNull(field))(() => ["default", `deserialize_with = "${PRESENT}"`]),
      ...when(field.skipNone)(() => ['skip_serializing_if = "Option::is_none"']),
    ];
  };

const spectaParts =
  (style: FieldStyle) =>
  (field: Field): readonly string[] =>
    pipe(
      style.specta(field),
      Option.map((ty) => `type = ${rustType(ty)}`),
      Option.toArray,
    );

const allowed = ({ ty }: Field): readonly string[] =>
  when(Predicate.isTagged(ty, "Optional") && Predicate.isTagged(ty.of, "Optional"))(() => [
    "clippy::option_option",
  ]);

export const fieldLines =
  (style: FieldStyle) =>
  (field: Field): readonly string[] => [
    ...docLines(style.indent)(field.doc),
    ...attribute({ name: "allow", parts: allowed(field), indent: style.indent }),
    ...attribute({ name: "serde", parts: serdeParts(style)(field), indent: style.indent }),
    ...attribute({ name: "specta", parts: spectaParts(style)(field), indent: style.indent }),
    `${style.indent}${style.visibility}${field.rust}: ${rustType(field.ty)},`,
  ];

export const renameAllCamel = (camel: boolean): readonly string[] =>
  when(camel)(() => ['rename_all = "camelCase"']);
