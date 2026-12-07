import { Array as Arr, String as Str, pipe } from "effect";
import { Minimatch } from "minimatch";

/**
 * Prefix of a glob that excludes paths.
 * @hime5 path-kit.glob.negation
 */
const NEGATION = "!";

/** Tells whether a path matches. */
export type Matcher = (path: string) => boolean;

/** Builds a matcher that accepts a path when any glob matches it, dotfiles included. */
export const matcher = (patterns: readonly string[]): Matcher => {
  const compiled = pipe(
    patterns,
    Arr.map((pattern) => new Minimatch(pattern, { dot: true })),
  );
  return (path) =>
    pipe(
      compiled,
      Arr.some((glob) => glob.match(path)),
    );
};

/** Tells whether a glob excludes paths. */
const isNegated = Str.startsWith(NEGATION);

/** Tells whether a glob includes paths. */
const isIncluded = (pattern: string): boolean => !isNegated(pattern);

/** Drops the exclusion prefix from a glob. */
const withoutNegation = Str.slice(NEGATION.length);

/**
 * Builds a matcher that accepts a path when an including glob matches and no excluding glob does.
 */
export const selects = (patterns: readonly string[]): Matcher => {
  const included = pipe(patterns, Arr.filter(isIncluded), matcher);
  const excluded = pipe(patterns, Arr.filter(isNegated), Arr.map(withoutNegation), matcher);
  return (path) => included(path) && !excluded(path);
};
