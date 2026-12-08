import { Array as Arr, Option, String as Str } from "effect";

/** @hime5 fu4.column.start Offset of the first character of the text, where counting begins when no newline precedes the position. */
const START = 0;

/** @hime5 fu4.column.after-newline Step from a newline to the first character of the line that follows it. */
const AFTER_NEWLINE = 1;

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
