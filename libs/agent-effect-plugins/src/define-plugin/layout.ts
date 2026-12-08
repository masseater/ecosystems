import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 agent-effect-plugins.layout.width Longest line a JSON array may be folded into. */
const WIDTH = 100;

/** @hime5 agent-effect-plugins.layout.step Spaces each nesting level adds in the generated JSON. */
const STEP = 2;

/** @hime5 agent-effect-plugins.layout.after-close Lines to skip past the closing bracket once an array is folded. */
const AFTER_CLOSE = 1;

/** @hime5 agent-effect-plugins.layout.closing Line that closes a JSON array. */
const CLOSING = /^\s*\]/u;

/** @hime5 agent-effect-plugins.layout.trailing-comma Comma that ends an array item line, removed when items are joined. */
const TRAILING_COMMA = /,$/u;

const indentOf = (line: string): number => Str.length(line) - Str.length(Str.trimStart(line));

const isPrimitiveAt =
  (indent: number) =>
  (line: string): boolean =>
    indentOf(line) === indent && !Str.endsWith("{")(line) && !Str.endsWith("[")(line);

const closeOf = (rest: readonly string[], indent: number): Option.Option<number> =>
  Arr.findFirstIndex(rest, (line) => indentOf(line) === indent && CLOSING.test(line));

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

export const formatted = (json: string): string =>
  pipe(Str.split(json, "\n"), collapsed, Arr.join("\n"));
