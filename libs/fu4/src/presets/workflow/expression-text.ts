import { Option, String as Str } from "effect";

/** @hime5 fu4.expression-text.open Delimiter that opens a GitHub Actions expression. */
const OPEN = "${{";

/** @hime5 fu4.expression-text.close Delimiter that closes a GitHub Actions expression. */
const CLOSE = "}}";

/** @hime5 fu4.expression-text.single Piece count when splitting on the opening delimiter that shows the text holds exactly one expression. */
const SINGLE = 2;

export const containsExpression = (text: string): boolean =>
  Option.match(Option.all([Str.indexOf(OPEN)(text), Str.indexOf(CLOSE)(text)]), {
    onNone: () => false,
    onSome: ([open, close]) => open < close,
  });

export const isExpressionAssigned = (text: string): boolean => {
  const trimmed = Str.trim(text);
  return (
    Str.startsWith(OPEN)(trimmed) &&
    Str.endsWith(CLOSE)(trimmed) &&
    Str.split(OPEN)(trimmed).length === SINGLE
  );
};
