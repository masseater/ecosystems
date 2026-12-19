import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 fu4.expression-text.open */
const OPEN = "${{";

/** @hime5 fu4.expression-text.close */
const CLOSE = "}}";

/** @hime5 fu4.expression-text.single */
const SINGLE = 2;

/** @hime5 fu4.expression-text.piece */
type Piece = readonly [string, Option.Option<string>];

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

const spanOf = (text: string): Option.Option<readonly [number, number]> =>
  Option.flatMap(Str.indexOf(OPEN)(text), (open) =>
    Option.map(Str.indexOf(CLOSE, open)(text), (close): readonly [number, number] => [
      open,
      close + CLOSE.length,
    ]),
  );

const pieceOf =
  (replace: (expression: string) => string) =>
  (rest: string): Piece =>
    Option.match(spanOf(rest), {
      onNone: (): Piece => [rest, Option.none()],
      onSome: ([open, end]): Piece => [
        Str.takeLeft(open)(rest) + replace(Str.slice(open, end)(rest)),
        Option.some(Str.slice(end)(rest)),
      ],
    });

export const replaceExpressions =
  (replace: (expression: string) => string) =>
  (text: string): string => {
    const piece = pieceOf(replace);
    return pipe(Arr.unfold(Option.some(text), Option.map(piece)), Arr.join(""));
  };
