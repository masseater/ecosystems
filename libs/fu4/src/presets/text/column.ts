import { lineStartAt } from "@r_masseater/node-repo/text";
import { Array as Arr, String as Str } from "effect";

/** @hime5 fu4.column.start */
const START = 0;

export const characterColumnOf =
  (text: string) =>
  (offset: number): number => {
    const before = Str.slice(START, offset)(text);
    return Arr.fromIterable(Str.slice(lineStartAt(text, offset))(before)).length;
  };
