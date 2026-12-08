import { Array as Arr, pipe } from "effect";
import { SentenceSplitterSyntax, split } from "sentence-splitter";

/** @hime5 textlint-rule-preset-ja.sentence-ranges.separators */
const SEPARATORS = ["。", "．", "！", "？"];

/** @hime5 textlint-rule-preset-ja.sentence-ranges.range */
export type Range = readonly [number, number];

export const sentenceRanges = (text: string): readonly Range[] =>
  pipe(
    split(text, { SeparatorParser: { separatorCharacters: SEPARATORS } }),
    Arr.filter((child) => child.type === SentenceSplitterSyntax.Sentence),
    Arr.map(({ range }): Range => range),
  );
