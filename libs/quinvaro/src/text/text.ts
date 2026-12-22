import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

/** @hime5 quinvaro.text.crlf */
const CRLF = "\r\n";

/** @hime5 quinvaro.text.lf */
const LF = "\n";

/** @hime5 quinvaro.text.space */
const SPACE = " ";

/** @hime5 quinvaro.text.ellipsis */
const ELLIPSIS = "…";

/** @hime5 quinvaro.text.none */
const NONE = 0;

/** @hime5 quinvaro.text.japanese-letters */
const JAPANESE_LETTERS = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gv;

/** @hime5 quinvaro.text.excerpt-options */
export interface ExcerptOptions {
  readonly max: number;
  readonly firstLineOnly?: boolean;
}

export const lineStartAt = (text: string, offset: number): number =>
  Option.match(Str.lastIndexOf(LF)(Str.slice(NONE, offset)(text)), {
    onNone: () => NONE,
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
  if (firstLineOnly) {
    return pipe(
      Str.split(text, LF),
      Arr.head,
      Option.getOrElse(() => ""),
    );
  }
  return Str.replaceAll(LF, SPACE)(text);
};

export const excerpt =
  ({ max, firstLineOnly = false }: ExcerptOptions) =>
  (text: string): string => {
    const line = flattened(text, firstLineOnly);
    return pipe(
      Option.liftPredicate(line, (candidate) => candidate.length > max),
      Option.match({
        onNone: () => line,
        onSome: (long) => `${Str.slice(NONE, max)(long)}${ELLIPSIS}`,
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
    Option.match({ onNone: () => NONE, onSome: (found) => found.length }),
  );
