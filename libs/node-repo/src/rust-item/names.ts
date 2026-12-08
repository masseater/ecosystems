import { Array, Boolean, Option, String, pipe } from "effect";

/** @hime5 node-repo.names.keywords Rust reserved words that a field name must be written as a raw identifier to use. */
const KEYWORDS = new Set([
  "as",
  "async",
  "await",
  "box",
  "break",
  "const",
  "continue",
  "dyn",
  "else",
  "enum",
  "extern",
  "false",
  "fn",
  "for",
  "gen",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "match",
  "mod",
  "move",
  "mut",
  "pub",
  "ref",
  "return",
  "static",
  "struct",
  "trait",
  "true",
  "try",
  "type",
  "unsafe",
  "use",
  "where",
  "while",
  "yield",
]);

/** @hime5 node-repo.names.lower-to-upper Finds a lowercase letter or digit followed by a capital, where a camel-case word starts. */
const LOWER_TO_UPPER = /(?<before>[a-z0-9])(?<after>[A-Z])/gu;

/** @hime5 node-repo.names.acronym-end Finds where an acronym ends and the next capitalized word starts. */
const ACRONYM_END = /(?<acronym>[A-Z]+)(?<next>[A-Z][a-z])/gu;

/** @hime5 node-repo.names.separator Runs of characters other than letters and digits that split words. */
const SEPARATOR = /[^A-Za-z0-9]+/u;

/** @hime5 node-repo.names.leading-digit Detects a name starting with a digit, which no Rust identifier may. */
const LEADING_DIGIT = /^[0-9]/u;

/** @hime5 node-repo.names.screaming Detects a name already written in uppercase with underscores. */
const SCREAMING = /^[A-Z][A-Z0-9_]*$/u;

/** @hime5 node-repo.names.inner-upper Capitals after the first letter, where serde rename rules insert separators. */
const INNER_UPPER = /(?<!^)(?<upper>[A-Z])/gu;

/** @hime5 node-repo.names.raw-prefix Marker that turns a Rust keyword into a raw identifier. */
const RAW_PREFIX = /^r#/u;

/** @hime5 node-repo.names.trailing-underscores Underscores at the end of a name, dropped before a numeric suffix is added. */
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
  pipe(identifier, String.replace(RAW_PREFIX, ""));

/** @hime5 node-repo.names.unrawable Rust keywords that cannot be raw identifiers and so get a suffix instead. */
const UNRAWABLE = new Set(["self", "super", "crate", "Self"]);

/** @hime5 node-repo.names.first-suffix First number appended to a name that collides with one already taken. */
const FIRST_SUFFIX = 2;

/** @hime5 node-repo.names.next-step Step between successive numbers tried for a colliding name. */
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

/** @hime5 node-repo.names.variant-rules Serde rename_all rules for enums paired with how each rewrites a variant name. */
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
