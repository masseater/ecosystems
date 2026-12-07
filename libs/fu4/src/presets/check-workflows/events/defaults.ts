import { Option, String as Str } from "effect";

import { parseGoFloat, quote } from "#/presets/text/index.ts";

/**
 * Words accepted as a boolean input default, compared case-insensitively.
 * @hime5 fu4.defaults.boolean-words
 */
const BOOLEANS = new Set(["true", "false"]);

/** The message actionlint gives when a number input default does not parse as a float. */
export const floatError = (text: string): Option.Option<string> =>
  Option.match(parseGoFloat(text), {
    onNone: () => Option.some(`strconv.ParseFloat: parsing ${quote(text)}: invalid syntax`),
    onSome: () => Option.none(),
  });

/** Tells whether a text is a valid boolean input default. */
export const isBoolean = (text: string): boolean => BOOLEANS.has(Str.toLowerCase(text));
