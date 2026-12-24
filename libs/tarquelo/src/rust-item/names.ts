import { Array, Boolean, Option, String, pipe } from "effect";

/** @hime5 tarquelo.names.keywords */
const KEYWORDS = new Set([
  "abstract",
  "as",
  "async",
  "await",
  "become",
  "box",
  "break",
  "const",
  "continue",
  "do",
  "dyn",
  "else",
  "enum",
  "extern",
  "false",
  "final",
  "fn",
  "for",
  "gen",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "macro",
  "match",
  "mod",
  "move",
  "mut",
  "override",
  "priv",
  "pub",
  "ref",
  "return",
  "static",
  "struct",
  "trait",
  "true",
  "try",
  "type",
  "typeof",
  "unsafe",
  "unsized",
  "use",
  "virtual",
  "where",
  "while",
  "yield",
]);

/** @hime5 tarquelo.names.lower-to-upper */
const LOWER_TO_UPPER = /(?<before>[a-z0-9])(?<after>[A-Z])/gu;

/** @hime5 tarquelo.names.acronym-end */
const ACRONYM_END = /(?<acronym>[A-Z]+)(?<next>[A-Z][a-z])/gu;

/** @hime5 tarquelo.names.separator */
const SEPARATOR = /[^A-Za-z0-9]+/u;

/** @hime5 tarquelo.names.leading-digit */
const LEADING_DIGIT = /^[0-9]/u;

/** @hime5 tarquelo.names.screaming */
const SCREAMING = /^[A-Z][A-Z0-9_]*$/u;

/** @hime5 tarquelo.names.inner-upper */
const INNER_UPPER = /(?<!^)(?<upper>[A-Z])/gu;

/** @hime5 tarquelo.names.raw-prefix */
const RAW_PREFIX = "r#";

/** @hime5 tarquelo.names.trailing-underscores */
const TRAILING_UNDERSCORES = /_+$/u;

const words = (value: string): readonly string[] =>
  pipe(
    value,
    String.replaceAll(LOWER_TO_UPPER, "$<before> $<after>"),
    String.replaceAll(ACRONYM_END, "$<acronym> $<next>"),
    String.split(SEPARATOR),
    Array.filter(String.isNonEmpty),
  );

const withLeadingDigit =
  (prefix: string) =>
  (value: string): string =>
    Boolean.match(LEADING_DIGIT.test(value), {
      onTrue: () => `${prefix}${value}`,
      onFalse: () => value,
    });

const capitalized = (word: string): string => pipe(word, String.toLowerCase, String.capitalize);

export const snakeCase = (value: string): string =>
  pipe(words(value), Array.map(String.toLowerCase), Array.join("_"), withLeadingDigit("field_"));

const pascalCase = (value: string): string =>
  pipe(words(value), Array.map(capitalized), Array.join(""), withLeadingDigit("V"));

export const screamingSnakeCase = (value: string): string =>
  Boolean.match(SCREAMING.test(value), {
    onTrue: () => value,
    onFalse: () => pipe(value, snakeCase, String.toUpperCase),
  });

export const plainIdentifier = (identifier: string): string =>
  Boolean.match(String.startsWith(RAW_PREFIX)(identifier), {
    onTrue: () => String.slice(RAW_PREFIX.length)(identifier),
    onFalse: () => identifier,
  });

/** @hime5 tarquelo.names.unrawable */
const UNRAWABLE = new Set(["self", "super", "crate", "Self"]);

/** @hime5 tarquelo.names.rust-identifier */
const RUST_IDENTIFIER = /^(?:_[A-Za-z0-9_]|[A-Za-z])[A-Za-z0-9_]*$/u;

/** @hime5 tarquelo.names.generated-code-names */
const USED_BY_GENERATED_CODE = new Set([
  "BTreeMap",
  "Box",
  "Deserialize",
  "Option",
  "Serialize",
  "String",
  "Vec",
  "bool",
  "f64",
  "i32",
  "i64",
  "serde",
  "serde_json",
  "std",
  "str",
  "u32",
  "u64",
]);

export const isRustIdentifier = (name: string): boolean =>
  RUST_IDENTIFIER.test(name) && !KEYWORDS.has(name) && !UNRAWABLE.has(name);

export const isTypeName = (name: string): boolean =>
  isRustIdentifier(name) && !USED_BY_GENERATED_CODE.has(name);

/** @hime5 tarquelo.names.first-suffix */
const FIRST_SUFFIX = 2;

/** @hime5 tarquelo.names.next-step */
const NEXT = 1;

const orFallback =
  (fallback: string) =>
  (value: string): string =>
    Boolean.match(String.isNonEmpty(value), { onTrue: () => value, onFalse: () => fallback });

const awayFromKeywords =
  (suffix: string) =>
  (value: string): string =>
    Boolean.match(UNRAWABLE.has(value), {
      onTrue: () => `${value}${suffix}`,
      onFalse: () => value,
    });

export const fieldIdentifier = (snake: string): string => {
  const safe = pipe(snake, orFallback("value"), awayFromKeywords("_"));
  return Boolean.match(KEYWORDS.has(safe), { onTrue: () => `r#${safe}`, onFalse: () => safe });
};

export const variantIdentifier = (value: string): string =>
  pipe(pascalCase(value), orFallback("Value"), awayFromKeywords("Value"));

const firstFree =
  (taken: readonly string[]) =>
  (separator: string) =>
  (name: string) =>
  (suffix: number): string => {
    const candidate = Boolean.match(suffix === FIRST_SUFFIX - NEXT, {
      onTrue: () => name,
      onFalse: () =>
        `${pipe(name, String.replace(TRAILING_UNDERSCORES, ""))}${separator}${globalThis.String(suffix)}`,
    });
    const used = pipe(taken, Array.contains(plainIdentifier(candidate)));
    return Boolean.match(used, {
      onTrue: () => firstFree(taken)(separator)(name)(Math.max(suffix + NEXT, FIRST_SUFFIX)),
      onFalse: () => candidate,
    });
  };

const distinctFrom =
  (separator: string) =>
  (taken: readonly string[]) =>
  (names: readonly string[]): readonly string[] =>
    pipe(
      names,
      Array.match({
        onEmpty: (): readonly string[] => [],
        onNonEmpty: ([name, ...rest]) => {
          const chosen = firstFree(taken)(separator)(name)(FIRST_SUFFIX - NEXT);
          return [chosen, ...distinctFrom(separator)([...taken, plainIdentifier(chosen)])(rest)];
        },
      }),
    );

export const distinct = (separator: string): ((names: readonly string[]) => readonly string[]) =>
  distinctFrom(separator)([]);

export const serdeCamelField = (field: string): string =>
  pipe(field, String.split("_"), Array.map(String.capitalize), Array.join(""), String.uncapitalize);

const snakeVariant =
  (separator: string) =>
  (variant: string): string =>
    pipe(variant, String.replaceAll(INNER_UPPER, `${separator}$<upper>`), String.toLowerCase);

/** @hime5 tarquelo.names.variant-rules */
const VARIANT_RULES: readonly (readonly [string, (variant: string) => string])[] = [
  ["lowercase", String.toLowerCase],
  ["kebab-case", snakeVariant("-")],
  ["snake_case", snakeVariant("_")],
  ["camelCase", String.uncapitalize],
  [
    "SCREAMING_SNAKE_CASE",
    (variant): string => pipe(variant, snakeVariant("_"), String.toUpperCase),
  ],
  ["UPPERCASE", String.toUpperCase],
];

/** @hime5 tarquelo.names.renamed */
export type Renamed = Readonly<{ variant: string; value: string }>;

export const variantRule = (variants: readonly Renamed[]): Option.Option<string> =>
  pipe(
    VARIANT_RULES,
    Array.findFirst(([, apply]) =>
      pipe(
        variants,
        Array.every(({ variant, value }) => apply(variant) === value),
      ),
    ),
    Option.map(([rule]) => rule),
  );
