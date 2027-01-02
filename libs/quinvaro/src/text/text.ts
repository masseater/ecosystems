import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

/** @hime5 quinvaro.text.crlf */
const CRLF = "\r\n";

/** @hime5 quinvaro.text.lf */
const LF = "\n";

/** @hime5 quinvaro.text.space */
const SPACE = " ";

/** @hime5 quinvaro.text.ellipsis */
const ELLIPSIS = "…";

/** @hime5 quinvaro.text.start */
const START = 0;

/** @hime5 quinvaro.text.no-letters */
const NO_LETTERS = 0;

/** @hime5 quinvaro.text.step */
const STEP = 1;

/** @hime5 quinvaro.text.last-bmp-code-unit */
const LAST_BMP_CODE_UNIT = 65_535;

/** @hime5 quinvaro.text.japanese-letters */
const JAPANESE_LETTERS = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gv;

/** @hime5 quinvaro.text.excerpt-options */
export interface ExcerptOptions {
  readonly max: number;
  readonly firstLineOnly?: boolean;
}

export const lineStartAt = (text: string, offset: number): number =>
  Option.match(Str.lastIndexOf(LF)(Str.slice(START, offset)(text)), {
    onNone: () => START,
    onSome: (index) => index + LF.length,
  });

export const withoutLeadingNewline = (text: string): string =>
  pipe(
    [CRLF, LF],
    Arr.findFirst((newline) => Str.startsWith(newline)(text)),
    Option.match({
      onNone: () => text,
      onSome: (newline) => Str.slice(newline.length)(text),
    }),
  );

const flattened = (text: string, firstLineOnly: boolean): string => {
  const lines = pipe(text, Str.replaceAll(CRLF, LF), Str.split(LF));
  if (firstLineOnly) {
    return Arr.headNonEmpty(lines);
  }
  return Arr.join(lines, SPACE);
};

const cutAt =
  (max: number) =>
  (text: string): string => {
    const cut = Str.slice(START, max)(text);
    const splitsPair =
      max > START &&
      pipe(
        Str.codePointAt(max - STEP)(text),
        Option.exists((point) => point > LAST_BMP_CODE_UNIT),
      );
    if (!splitsPair) {
      return cut;
    }
    return Str.slice(START, max - STEP)(text);
  };

export const excerpt =
  ({ max, firstLineOnly = false }: ExcerptOptions) =>
  (text: string): string => {
    const line = flattened(text, firstLineOnly);
    return pipe(
      Option.liftPredicate(line, (candidate) => candidate.length > max),
      Option.match({
        onNone: () => line,
        onSome: (long) => `${cutAt(max)(long)}${ELLIPSIS}`,
      }),
    );
  };

const textOfBlock = (block: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(
      block,
      (candidate): candidate is { readonly type: "text"; readonly text: string } =>
        Predicate.hasProperty(candidate, "type") &&
        candidate.type === "text" &&
        Predicate.hasProperty(candidate, "text") &&
        Predicate.isString(candidate.text),
    ),
    Option.map(({ text }) => text),
  );

const blocksOf = (content: unknown): readonly unknown[] => {
  if (Arr.isArray(content)) {
    return content;
  }
  return [];
};

export const textBlocksOf = (content: unknown): string =>
  pipe(blocksOf(content), Arr.map(textOfBlock), Arr.getSomes, Arr.join(LF));

export const japaneseLetterCount = (text: string): number =>
  pipe(
    Str.match(text, JAPANESE_LETTERS),
    Option.match({ onNone: () => NO_LETTERS, onSome: (found) => found.length }),
  );
