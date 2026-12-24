import type { CssVariables } from "#/css-variables.ts";

/** @hime5 react-ui.to-wavy-letters.wavy-letter */
type WavyLetter = Readonly<{ key: string; letter: string; style: CssVariables }>;

export const toWavyLetters = (text: string): readonly WavyLetter[] =>
  Array.from(new Intl.Segmenter().segment(text), ({ segment: letter }, index) => ({
    key: `${letter}-${index}`,
    letter,
    style: { "--i": index },
  }));
