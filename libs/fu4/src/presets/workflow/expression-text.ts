import { Option, String as Str } from "effect";

/**
 * Delimiter that opens a GitHub Actions expression.
 * @hime5 fu4.expression-text.open
 */
const OPEN = "${{";

/**
 * Delimiter that closes a GitHub Actions expression.
 * @hime5 fu4.expression-text.close
 */
const CLOSE = "}}";

/**
 * Piece count when splitting on the opening delimiter that shows the text holds exactly one
 * expression.
 * @hime5 fu4.expression-text.single
 */
const SINGLE = 2;

/** Tells whether text has an expression opening before a closing delimiter anywhere in it. */
export const containsExpression = (text: string): boolean =>
  Option.match(Option.all([Str.indexOf(OPEN)(text), Str.indexOf(CLOSE)(text)]), {
    onNone: () => false,
    onSome: ([open, close]) => open < close,
  });

/** Tells whether a whole value is one expression, so its type is known only at run time. */
export const isExpressionAssigned = (text: string): boolean => {
  const trimmed = Str.trim(text);
  return (
    Str.startsWith(OPEN)(trimmed) &&
    Str.endsWith(CLOSE)(trimmed) &&
    Str.split(OPEN)(trimmed).length === SINGLE
  );
};
