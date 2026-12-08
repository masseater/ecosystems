import { Array, Boolean, Option, pipe } from "effect";

import { distinct, variantIdentifier, variantRule } from "#/rust-item/index.ts";
import type { Renamed, Enumeration } from "#/rust-item/index.ts";
import { attribute, docLines, escape } from "#/rust-text.ts";

/**
 * How serde should map Rust variant names to wire strings: one rename_all rule or a rename per
 * variant.
 */
export interface VariantNaming {
  readonly renameAll: readonly string[];
  readonly perVariant: (value: string) => readonly string[];
}

/** Pairs each wire string with a unique Rust variant identifier derived from it. */
export const variantsOf = (values: readonly string[]): readonly Renamed[] => {
  const names = pipe(values, Array.map(variantIdentifier), distinct(""));
  return pipe(
    values,
    Array.zipWith(names, (value, variant) => ({ variant, value })),
  );
};

/**
 * Finds the serde case rule that maps every variant to its value, none when names already match, or
 * nothing when no rule fits.
 */
const ruleFor = (variants: readonly Renamed[]): Option.Option<Option.Option<string>> => {
  const identity = pipe(
    variants,
    Array.every(({ variant, value }) => variant === value),
  );
  return Boolean.match(identity, {
    onTrue: () => Option.some(Option.none()),
    onFalse: () => pipe(variantRule(variants), Option.map(Option.some)),
  });
};

/** Decides whether an enum uses a rename_all rule, no renaming or per-variant renames. */
export const variantNaming = (variants: readonly Renamed[]): VariantNaming => {
  const rule = ruleFor(variants);
  return {
    renameAll: pipe(
      rule,
      Option.flatten,
      Option.map((name) => `rename_all = "${name}"`),
      Option.toArray,
    ),
    perVariant: (value) =>
      Boolean.match(Option.isSome(rule), {
        onTrue: () => [],
        onFalse: () => [`rename = "${escape(value)}"`],
      }),
  };
};

/**
 * Indentation of a match arm inside a generated impl method.
 * @hime5 node-repo.render-enum.match-arm-indent
 */
const ARM = "            ";

/** Writes the method that returns the wire string of a variant. */
const asStr = (variants: readonly Renamed[]): readonly string[] => [
  "    #[must_use]",
  "    pub const fn as_str(self) -> &'static str {",
  "        match self {",
  ...pipe(
    variants,
    Array.map(({ variant, value }) => `${ARM}Self::${variant} => "${escape(value)}",`),
  ),
  "        }",
  "    }",
];

/** Writes the method that reads a wire string back into a variant. */
const parse = (variants: readonly Renamed[]): readonly string[] => [
  "    #[must_use]",
  "    pub fn parse(value: &str) -> Option<Self> {",
  "        match value {",
  ...pipe(
    variants,
    Array.map(({ variant, value }) => `${ARM}"${escape(value)}" => Some(Self::${variant}),`),
  ),
  `${ARM}_ => None,`,
  "        }",
  "    }",
];

/** Writes one enum variant with its rename attribute when it needs one. */
const variantLines =
  (naming: VariantNaming) =>
  ({ variant, value }: Renamed): readonly string[] =>
    pipe(
      attribute({ name: "serde", parts: naming.perVariant(value), indent: "    " }),
      Array.append(`    ${variant},`),
    );

/** Writes a Rust string enum with serde naming and as_str and parse helpers. */
export const enumLines =
  (derive: string) =>
  ({ name, doc, values }: Enumeration): readonly string[] => {
    const variants = variantsOf(values);
    const naming = variantNaming(variants);
    return [
      ...docLines("")(doc),
      derive,
      ...attribute({ name: "serde", parts: naming.renameAll, indent: "" }),
      `pub enum ${name} {`,
      ...pipe(variants, Array.flatMap(variantLines(naming))),
      "}",
      "",
      `impl ${name} {`,
      ...asStr(variants),
      "",
      ...parse(variants),
      "}",
    ];
  };
