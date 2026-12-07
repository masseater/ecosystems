import { Array, Boolean, pipe } from "effect";

import { rustType } from "#/render-rust/rust-type.ts";
import { plainIdentifier, serdeCamelField } from "#/rust-item/index.ts";
import type { Field, Ty } from "#/rust-item/index.ts";
import { attribute, docLines, escape, when } from "#/rust-text.ts";

/**
 * How struct fields are rendered: visibility, indentation, camel-case renaming and the specta type
 * override.
 */
export interface FieldStyle {
  readonly specta: (ty: Ty) => Ty;
  readonly visibility: string;
  readonly indent: string;
  readonly camel: boolean;
}

/** Tells whether any field's JSON key differs from its Rust identifier. */
export const camelCased = (fields: readonly Field[]): boolean =>
  pipe(
    fields,
    Array.some(({ rust, key }) => plainIdentifier(rust) !== key),
  );

/** Serde attribute parts a field needs for its JSON key and for omitting absent options. */
const serdeParts =
  (camel: boolean) =>
  (field: Field): readonly string[] => {
    const plain = plainIdentifier(field.rust);
    const expected = Boolean.match(camel, {
      onTrue: () => serdeCamelField(plain),
      onFalse: () => plain,
    });
    return [
      ...when(expected !== field.key)(() => [`rename = "${escape(field.key)}"`]),
      ...when(field.skipNone)(() => ['skip_serializing_if = "Option::is_none"']),
    ];
  };

/**
 * Specta attribute part overriding a field's type when the TypeScript export needs another type.
 */
const spectaParts =
  (style: FieldStyle) =>
  (field: Field): readonly string[] => {
    const override = rustType(style.specta(field.ty));
    return when(override !== rustType(field.ty))(() => [`type = ${override}`]);
  };

/** Renders a field's docs, attributes and declaration as Rust source lines. */
export const fieldLines =
  (style: FieldStyle) =>
  (field: Field): readonly string[] => [
    ...docLines(style.indent)(field.doc),
    ...attribute({ name: "serde", parts: serdeParts(style.camel)(field), indent: style.indent }),
    ...attribute({ name: "specta", parts: spectaParts(style)(field), indent: style.indent }),
    `${style.indent}${style.visibility}${field.rust}: ${rustType(field.ty)},`,
  ];

/** Container attribute part that renames every field to camelCase when the struct uses it. */
export const renameAllCamel = (camel: boolean): readonly string[] =>
  when(camel)(() => ['rename_all = "camelCase"']);
