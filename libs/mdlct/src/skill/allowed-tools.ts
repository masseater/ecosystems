import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";
import { isScalar, isSeq, parseDocument } from "yaml";
import type { Scalar } from "yaml";

import { shellWordsIn } from "./shell-words.ts";
import type { ShellWord } from "./shell-words.ts";

/** @hime5 mdlct.allowed-tools.field */
const ALLOWED_TOOLS = "allowed-tools";

/** @hime5 mdlct.allowed-tools.bash-tool */
const BASH_TOOL = "Bash(";

/** @hime5 mdlct.allowed-tools.open */
const OPEN = "(";

/** @hime5 mdlct.allowed-tools.close */
const CLOSE = ")";

/** @hime5 mdlct.allowed-tools.one */
const ONE = 1;

/** @hime5 mdlct.allowed-tools.start */
const START = 0;

const itemsOf = (value: unknown): readonly unknown[] => {
  if (isSeq(value)) {
    return value.items;
  }
  return [value];
};

const toolsIn = (yaml: string): readonly Scalar<string>[] => {
  const document = parseDocument(yaml);
  if (Arr.isReadonlyArrayNonEmpty(document.errors)) {
    return [];
  }
  return pipe(
    itemsOf(document.get(ALLOWED_TOOLS, true)),
    Arr.filter((node): node is Scalar<string> => isScalar(node) && Predicate.isString(node.value)),
  );
};

const closingIn = (rest: string): Option.Option<number> => {
  let depth = ONE;
  for (const [index, mark] of Str.split(rest, "").entries()) {
    if (mark === OPEN) {
      depth += ONE;
    }
    if (mark === CLOSE) {
      depth -= ONE;
    }
    if (depth === START) {
      return Option.some(index);
    }
  }
  return Str.lastIndexOf(CLOSE)(rest);
};

const bashWordsIn = (tools: string): readonly ShellWord[] => {
  const [, pieces] = Arr.mapAccum(Str.split(tools, BASH_TOOL), START, (from, piece) => [
    from + piece.length + BASH_TOOL.length,
    { from, piece },
  ]);
  return pipe(
    pieces,
    Arr.drop(ONE),
    Arr.flatMap(({ from, piece }) =>
      pipe(
        closingIn(piece),
        Option.map((close) => shellWordsIn(Str.slice(START, close)(piece))),
        Option.getOrElse((): readonly ShellWord[] => []),
        Arr.map(({ value, at }) => ({ value, at: from + at })),
      ),
    ),
  );
};

const placedIn =
  (yaml: string) =>
  ({ value: tools, range }: Scalar<string>): readonly ShellWord[] => {
    const [start = START, end = START] = range ?? [];
    const written = Str.slice(start, end)(yaml);
    const contiguous = Str.indexOf(tools)(written);
    const offsetOf = ({ value, at }: ShellWord): number =>
      pipe(
        contiguous,
        Option.map((offset) => offset + at),
        Option.orElse(() => Str.indexOf(value)(written)),
        Option.getOrElse(() => START),
      );
    return pipe(
      bashWordsIn(tools),
      Arr.map((word) => ({ value: word.value, at: start + offsetOf(word) })),
    );
  };

/** @internal */
export const allowedCommandWordsIn = (yaml: string): readonly ShellWord[] =>
  pipe(toolsIn(yaml), Arr.flatMap(placedIn(yaml)));
