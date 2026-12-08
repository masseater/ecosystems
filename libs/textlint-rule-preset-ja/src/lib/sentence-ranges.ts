import { Array as Arr, pipe } from "effect";
import { SentenceSplitterSyntax, split } from "sentence-splitter";

/**
 * Characters that end a Japanese sentence.
 * @hime5 textlint-rule-preset-ja.sentence-ranges.separators
 */
const SEPARATORS = ["。", "．", "！", "？"];

/** Start and end offsets of a stretch of text. */
export type Range = readonly [number, number];

/** Finds where each sentence of a Japanese text starts and ends. */
export const sentenceRanges = (text: string): readonly Range[] =>
  pipe(
    split(text, { SeparatorParser: { separatorCharacters: SEPARATORS } }),
    Arr.filter((child) => child.type === SentenceSplitterSyntax.Sentence),
    Arr.map(({ range }): Range => range),
  );
