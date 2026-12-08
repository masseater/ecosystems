import { Array as Arr, pipe } from "effect";
import { SentenceSplitterSyntax, split } from "sentence-splitter";

/** @hime5 textlint-rule-preset-ja.sentence-ranges.separators Characters that end a Japanese sentence. */
const SEPARATORS = ["。", "．", "！", "？"];

export type Range = readonly [number, number];

export const sentenceRanges = (text: string): readonly Range[] =>
  pipe(
    split(text, { SeparatorParser: { separatorCharacters: SEPARATORS } }),
    Arr.filter((child) => child.type === SentenceSplitterSyntax.Sentence),
    Arr.map(({ range }): Range => range),
  );
