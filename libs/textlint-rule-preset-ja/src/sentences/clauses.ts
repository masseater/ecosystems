import { Array as Arr, Option, Order, pipe } from "effect";
import type { SentencePairMarkContext } from "sentence-splitter";

import type { Morpheme } from "#/morphemes/index.ts";

import { encloses, isComma, isSymbol, isTrailingSymbol } from "./sentences.ts";
import type { TokenizedSentence, Word } from "./sentences.ts";

/** @hime5 textlint-rule-preset-ja.clauses.quotation-marks */
const QUOTATION_MARKS: ReadonlySet<string> = new Set(["「", "『"]);

/** @hime5 textlint-rule-preset-ja.clauses.parenthesis-marks */
const PARENTHESIS_MARKS: ReadonlySet<string> = new Set(["(", "（"]);

/** @hime5 textlint-rule-preset-ja.clauses.unit */
export type Unit = Word | { readonly kind: "quotation"; readonly at: number };

/** @hime5 textlint-rule-preset-ja.clauses.morpheme-test */
export type MorphemeTest = (morpheme: Morpheme) => boolean;

const opensWith =
  (marks: ReadonlySet<string>) =>
  (pair: SentencePairMarkContext): boolean =>
    marks.has(pair.pairMark.start);

const insideAny =
  (pairs: readonly SentencePairMarkContext[]) =>
  (at: number): boolean =>
    pipe(
      pairs,
      Arr.some((pair) => encloses(pair, at)),
    );

const outermost = (
  pairs: readonly SentencePairMarkContext[],
): readonly SentencePairMarkContext[] => {
  const inside = insideAny(pairs);
  return pipe(
    pairs,
    Arr.filter(({ range: [open] }) => !inside(open)),
  );
};

const isQuotation = opensWith(QUOTATION_MARKS);

const isParenthesis = opensWith(PARENTHESIS_MARKS);

const quotationsOf = ({ pairs }: TokenizedSentence): readonly SentencePairMarkContext[] =>
  outermost(pipe(pairs, Arr.filter(isQuotation)));

const quotationOf = ({ range: [open] }: SentencePairMarkContext): Unit => ({
  kind: "quotation",
  at: open,
});

export const unitsOf = (sentence: TokenizedSentence): readonly Unit[] => {
  const quotations = quotationsOf(sentence);
  const quoted = insideAny(quotations);
  const unquoted = pipe(
    sentence.words,
    Arr.filter((word) => !quoted(word.at)),
  );
  return Arr.sortWith(
    [...unquoted, ...pipe(quotations, Arr.map(quotationOf))],
    (unit) => unit.at,
    Order.Number,
  );
};

export const clausesOf = (sentence: TokenizedSentence): readonly (readonly Unit[])[] => {
  const units = unitsOf(sentence);
  const quoted = insideAny(quotationsOf(sentence));
  const parentheses = pipe(
    sentence.pairs,
    Arr.filter(isParenthesis),
    Arr.filter(({ range: [open] }) => !quoted(open)),
  );
  const innermost = (unit: Unit): Option.Option<SentencePairMarkContext> =>
    pipe(
      parentheses,
      Arr.findLast((pair) => encloses(pair, unit.at)),
    );
  const within = (pair: SentencePairMarkContext): readonly Unit[] =>
    pipe(
      units,
      Arr.filter((unit) => Option.exists(innermost(unit), (found) => found === pair)),
    );
  const outside = pipe(
    units,
    Arr.filter((unit) => Option.isNone(innermost(unit))),
  );
  return [outside, ...pipe(parentheses, Arr.map(within))];
};

export const isMorpheme =
  (test: MorphemeTest) =>
  (unit: Unit): boolean =>
    unit.kind === "morpheme" && test(unit.morpheme);

export const isCommaUnit = isMorpheme(isComma);

export const isTrailingUnit = isMorpheme(isTrailingSymbol);

export const isContent = (unit: Unit): boolean => !isMorpheme(isSymbol)(unit);
