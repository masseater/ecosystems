import { Array, Boolean, Option, String, pipe } from "effect";

/**
 * Rust reserved words that a field name must be written as a raw identifier to use.
 * @hime5 node-repo.names.keywords
 */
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

/**
 * Finds a lowercase letter or digit followed by a capital, where a camel-case word starts.
 * @hime5 node-repo.names.lower-to-upper
 */
const LOWER_TO_UPPER = /(?<before>[a-z0-9])(?<after>[A-Z])/gu;

/**
 * Finds where an acronym ends and the next capitalized word starts.
 * @hime5 node-repo.names.acronym-end
 */
const ACRONYM_END = /(?<acronym>[A-Z]+)(?<next>[A-Z][a-z])/gu;

/**
 * Runs of characters other than letters and digits that split words.
 * @hime5 node-repo.names.separator
 */
const SEPARATOR = /[^A-Za-z0-9]+/u;

/**
 * Detects a name starting with a digit, which no Rust identifier may.
 * @hime5 node-repo.names.leading-digit
 */
const LEADING_DIGIT = /^[0-9]/u;

/**
 * Detects a name already written in uppercase with underscores.
 * @hime5 node-repo.names.screaming
 */
const SCREAMING = /^[A-Z][A-Z0-9_]*$/u;

/**
 * Capitals after the first letter, where serde rename rules insert separators.
 * @hime5 node-repo.names.inner-upper
 */
const INNER_UPPER = /(?<!^)(?<upper>[A-Z])/gu;

/**
 * Marker that turns a Rust keyword into a raw identifier.
 * @hime5 node-repo.names.raw-prefix
 */
const RAW_PREFIX = /^r#/u;

/**
 * Underscores at the end of a name, dropped before a numeric suffix is added.
 * @hime5 node-repo.names.trailing-underscores
 */
const TRAILING_UNDERSCORES = /_+$/u;

/** Splits a name in any casing into its words. */
const words = (value: string): readonly string[] =>
  pipe(
    value,
    String.replaceAll(LOWER_TO_UPPER, "$<before> $<after>"),
    String.replaceAll(ACRONYM_END, "$<acronym> $<next>"),
    String.split(SEPARATOR),
    Array.filter(String.isNonEmpty),
  );

/** Prefixes a name that starts with a digit so it becomes a valid Rust identifier. */
const withLeadingDigit =
  (prefix: string) =>
  (value: string): string =>
    Boolean.match(LEADING_DIGIT.test(value), {
      onTrue: () => `${prefix}${value}`,
      onFalse: () => value,
    });

/** Writes a word with only its first letter in uppercase. */
const capitalized = (word: string): string => pipe(word, String.toLowerCase, String.capitalize);

/** Converts a name to the lowercase underscore form Rust uses for fields. */
export const snakeCase = (value: string): string =>
  pipe(words(value), Array.map(String.toLowerCase), Array.join("_"), withLeadingDigit("field_"));

/** Converts a name to the capitalized form Rust uses for types and variants. */
const pascalCase = (value: string): string =>
  pipe(words(value), Array.map(capitalized), Array.join(""), withLeadingDigit("V"));

/**
 * Converts a name to the uppercase underscore form Rust uses for constants, keeping one already in
 * that form.
 */
export const screamingSnakeCase = (value: string): string =>
  Boolean.match(SCREAMING.test(value), {
    onTrue: () => value,
    onFalse: () => pipe(value, snakeCase, String.toUpperCase),
  });

/** Identifier without its raw marker, for comparing names. */
export const plainIdentifier = (identifier: string): string =>
  pipe(identifier, String.replace(RAW_PREFIX, ""));

/**
 * Rust keywords that cannot be raw identifiers and so get a suffix instead.
 * @hime5 node-repo.names.unrawable
 */
const UNRAWABLE = new Set(["self", "super", "crate", "Self"]);

/**
 * First number appended to a name that collides with one already taken.
 * @hime5 node-repo.names.first-suffix
 */
const FIRST_SUFFIX = 2;

/**
 * Step between successive numbers tried for a colliding name.
 * @hime5 node-repo.names.next-step
 */
const NEXT = 1;

/** Uses a fallback when a converted name came out empty. */
const orFallback =
  (fallback: string) =>
  (value: string): string =>
    Boolean.match(String.isNonEmpty(value), { onTrue: () => value, onFalse: () => fallback });

/** Adds a suffix to a name that is a keyword Rust cannot write as a raw identifier. */
const awayFromKeywords =
  (suffix: string) =>
  (value: string): string =>
    Boolean.match(UNRAWABLE.has(value), {
      onTrue: () => `${value}${suffix}`,
      onFalse: () => value,
    });

/**
 * Makes a valid Rust field identifier from a snake-case name, using a raw identifier for keywords.
 */
export const fieldIdentifier = (snake: string): string => {
  const safe = pipe(snake, orFallback("value"), awayFromKeywords("_"));
  return Boolean.match(KEYWORDS.has(safe), { onTrue: () => `r#${safe}`, onFalse: () => safe });
};

/** Makes a valid Rust enum variant identifier from a value. */
export const variantIdentifier = (value: string): string =>
  pipe(pascalCase(value), orFallback("Value"), awayFromKeywords("Value"));

/** Finds the first numbered form of a name that no earlier name has taken. */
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

/** Gives each name a form not already taken, numbering later duplicates. */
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

/** Makes a list of names unique by numbering duplicates with a separator. */
export const distinct = (separator: string): ((names: readonly string[]) => readonly string[]) =>
  distinctFrom(separator)([]);

/**
 * Name serde's camelCase rename gives a snake-case field, used to check whether one rule covers all
 * fields.
 */
export const serdeCamelField = (field: string): string =>
  pipe(field, String.split("_"), Array.map(String.capitalize), Array.join(""), String.uncapitalize);

/**
 * Lowercases a variant name with a separator before each inner capital, as serde's case rules do.
 */
const snakeVariant =
  (separator: string) =>
  (variant: string): string =>
    pipe(variant, String.replaceAll(INNER_UPPER, `${separator}$<upper>`), String.toLowerCase);

/**
 * Serde rename_all rules for enums paired with how each rewrites a variant name.
 * @hime5 node-repo.names.variant-rules
 */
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

/** A Rust variant name paired with the serialized value it must produce. */
export type Renamed = Readonly<{ variant: string; value: string }>;

/**
 * Finds the serde rename_all rule that turns every variant into its value, so no per-variant
 * renames are needed.
 */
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
