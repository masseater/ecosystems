import { Option, String as Str, pipe } from "effect";

/** @hime5 fu4.subfeature.whitespace Detects whether a searched text has whitespace, which decides between a plain and a flexible match. */
const WHITESPACE = /\s/u;

/** @hime5 fu4.subfeature.whitespace-runs Matches each stretch of whitespace so it can match any amount of whitespace in the feature. */
const RUNS = /\s+/gu;

/** @hime5 fu4.subfeature.regex-special Characters with a meaning in regular expressions, escaped before searched text becomes a pattern. */
const SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

export type Fragment =
  | { readonly type: "raw"; readonly text: string }
  | { readonly type: "pattern"; readonly pattern: RegExp };

export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface Subfeature {
  readonly after: number;
  readonly fragment: Fragment;
}

const escaped = (text: string): string => Str.replaceAll(SPECIAL, String.raw`\$&`)(text);

export const fragmentOf = (text: string): Fragment => {
  if (!WHITESPACE.test(text)) {
    return { type: "raw", text };
  }
  return {
    type: "pattern",
    pattern: new RegExp(Str.replaceAll(RUNS, String.raw`\s+`)(escaped(text)), "u"),
  };
};

export const subfeatureOf =
  (after: number) =>
  (text: string): Subfeature => ({
    after,
    fragment: fragmentOf(text),
  });

/** @hime5 fu4.subfeature.whole-match Index of the entire match in a regular expression result. */
const WHOLE = 0;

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

/** @hime5 fu4.subfeature.start Offset from which a search covers the whole feature. */
const START = 0;

export const subfeature = subfeatureOf(START);
