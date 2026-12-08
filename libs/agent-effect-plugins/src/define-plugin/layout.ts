import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Longest line a JSON array may be folded into.
 * @hime5 agent-effect-plugins.layout.width
 */
const WIDTH = 100;

/**
 * Spaces each nesting level adds in the generated JSON.
 * @hime5 agent-effect-plugins.layout.step
 */
const STEP = 2;

/**
 * Lines to skip past the closing bracket once an array is folded.
 * @hime5 agent-effect-plugins.layout.after-close
 */
const AFTER_CLOSE = 1;

/**
 * Line that closes a JSON array.
 * @hime5 agent-effect-plugins.layout.closing
 */
const CLOSING = /^\s*\]/u;

/**
 * Comma that ends an array item line, removed when items are joined.
 * @hime5 agent-effect-plugins.layout.trailing-comma
 */
const TRAILING_COMMA = /,$/u;

/** Counts the leading whitespace of a line. */
const indentOf = (line: string): number => Str.length(line) - Str.length(Str.trimStart(line));

/** Tells whether a line is a scalar item at the given depth, not an opening object or array. */
const isPrimitiveAt =
  (indent: number) =>
  (line: string): boolean =>
    indentOf(line) === indent && !Str.endsWith("{")(line) && !Str.endsWith("[")(line);

/** Finds the line that closes an array opened at a given depth. */
const closeOf = (rest: readonly string[], indent: number): Option.Option<number> =>
  Arr.findFirstIndex(rest, (line) => indentOf(line) === indent && CLOSING.test(line));

/**
 * Folds an array's lines into one line when all items are scalars and the result fits the width.
 */
const inlineOf = (head: string, rest: readonly string[], close: number): Option.Option<string> => {
  const items = Arr.take(rest, close);
  const itemIndent = indentOf(head) + STEP;
  const closing = pipe(
    Arr.get(rest, close),
    Option.map(Str.trim),
    Option.getOrElse(() => "]"),
  );
  const line = `${head}${pipe(
    items,
    Arr.map((item) => pipe(Str.trim(item), Str.replace(TRAILING_COMMA, ""))),
    Arr.join(", "),
  )}${closing}`;
  return Option.liftPredicate(
    line,
    () =>
      Arr.isReadonlyArrayNonEmpty(items) &&
      pipe(items, Arr.every(isPrimitiveAt(itemIndent))) &&
      Str.length(line) <= WIDTH,
  );
};

/** Walks pretty-printed JSON lines and folds every short scalar array onto one line. */
const collapsed = (lines: readonly string[]): readonly string[] =>
  Arr.matchLeft(lines, {
    onEmpty: (): readonly string[] => [],
    onNonEmpty: (head, rest): readonly string[] => {
      const inline = pipe(
        Option.liftPredicate(head, Str.endsWith("[")),
        Option.flatMap(() => closeOf(rest, indentOf(head))),
        Option.flatMap((close) =>
          pipe(
            inlineOf(head, rest, close),
            Option.map((line) => [line, ...collapsed(Arr.drop(rest, close + AFTER_CLOSE))]),
          ),
        ),
      );
      return Option.getOrElse(inline, () => [head, ...collapsed(rest)]);
    },
  });

/**
 * Lays out generated JSON the way the formatter would, with short arrays on one line, so written
 * plugin files stay unchanged after formatting.
 */
export const formatted = (json: string): string =>
  pipe(Str.split(json, "\n"), collapsed, Arr.join("\n"));
