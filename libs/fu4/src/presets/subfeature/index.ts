import { Option, String as Str, pipe } from "effect";

/**
 * Detects whether a searched text has whitespace, which decides between a plain and a flexible
 * match.
 * @hime5 fu4.subfeature.whitespace
 */
const WHITESPACE = /\s/u;

/**
 * Matches each stretch of whitespace so it can match any amount of whitespace in the feature.
 * @hime5 fu4.subfeature.whitespace-runs
 */
const RUNS = /\s+/gu;

/**
 * Characters with a meaning in regular expressions, escaped before searched text becomes a pattern.
 * @hime5 fu4.subfeature.regex-special
 */
const SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

/**
 * Text to search for within a finding's feature, either as exact text or as a whitespace-tolerant
 * pattern.
 */
export type Fragment =
  | { readonly type: "raw"; readonly text: string }
  | { readonly type: "pattern"; readonly pattern: RegExp };

/** Offsets of the located text within the feature, end exclusive. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** A part of a finding's feature to highlight, searched from a given offset onward. */
export interface Subfeature {
  readonly after: number;
  readonly fragment: Fragment;
}

/** Escapes regular expression characters so the text matches literally. */
const escaped = (text: string): string => Str.replaceAll(SPECIAL, String.raw`\$&`)(text);

/**
 * Turns text into an exact search, or into a pattern that tolerates different whitespace when it
 * contains any.
 */
export const fragmentOf = (text: string): Fragment => {
  if (!WHITESPACE.test(text)) {
    return { type: "raw", text };
  }
  return {
    type: "pattern",
    pattern: new RegExp(Str.replaceAll(RUNS, String.raw`\s+`)(escaped(text)), "u"),
  };
};

/** Builds a search for text that starts looking at an offset within the feature. */
export const subfeatureOf =
  (after: number) =>
  (text: string): Subfeature => ({
    after,
    fragment: fragmentOf(text),
  });

/**
 * Index of the entire match in a regular expression result.
 * @hime5 fu4.subfeature.whole-match
 */
const WHOLE = 0;

/** Finds where a fragment first occurs in the focused text. */
const found = (fragment: Fragment, focus: string): Option.Option<Span> => {
  if (fragment.type === "raw") {
    return pipe(
      Str.indexOf(fragment.text)(focus),
      Option.map((start) => ({ start, end: start + fragment.text.length })),
    );
  }
  return pipe(
    Option.fromNullishOr(fragment.pattern.exec(focus)),
    Option.map((match) => ({ start: match.index, end: match.index + match[WHOLE].length })),
  );
};

/** Finds a part inside a feature and gives its offsets relative to the whole feature. */
export const locateWithin =
  (subfeature: Subfeature) =>
  (feature: string): Option.Option<Span> =>
    pipe(
      found(subfeature.fragment, Str.slice(subfeature.after)(feature)),
      Option.map((span) => ({
        start: span.start + subfeature.after,
        end: span.end + subfeature.after,
      })),
    );

/**
 * Offset from which a search covers the whole feature.
 * @hime5 fu4.subfeature.start
 */
const START = 0;

/** Builds a search for text anywhere in the feature. */
export const subfeature = subfeatureOf(START);
