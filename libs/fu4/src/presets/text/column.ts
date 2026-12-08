import { Array as Arr, Option, String as Str } from "effect";

/**
 * Offset of the first character of the text, where counting begins when no newline precedes the
 * position.
 * @hime5 fu4.column.start
 */
const START = 0;

/**
 * Step from a newline to the first character of the line that follows it.
 * @hime5 fu4.column.after-newline
 */
const AFTER_NEWLINE = 1;

/**
 * Counts the characters between the start of the line and an offset, so a position is reported in
 * characters rather than UTF-16 code units.
 */
export const characterColumnOf =
  (text: string) =>
  (offset: number): number => {
    const before = Str.slice(START, offset)(text);
    const lineStart = Option.match(Str.lastIndexOf("\n")(before), {
      onNone: () => START,
      onSome: (index) => index + AFTER_NEWLINE,
    });
    return Arr.fromIterable(Str.slice(lineStart)(before)).length;
  };
