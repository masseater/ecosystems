import type { CssVariables } from "#/css-variables.ts";

/**
 * One character of an animated heading, with a stable React key and the CSS variable giving its
 * position.
 */
export type WavyLetter = Readonly<{ key: string; letter: string; style: CssVariables }>;

/**
 * Splits text into characters each carrying its index as a CSS variable, so a wave animation can
 * delay each one.
 */
export const toWavyLetters = (text: string): readonly WavyLetter[] =>
  Array.from(text, (letter, index) => ({
    key: `${letter}-${index}`,
    letter,
    style: { "--i": index },
  }));
