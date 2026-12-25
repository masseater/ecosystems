import { startsWithAny } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Order, String as Str, pipe } from "effect";
import { forEachChild, parse } from "unbash";
import type { ParsedScript, SyntaxNode } from "unbash";

/** @hime5 mdlct.shell-words.start */
const START = 0;

/** @hime5 mdlct.shell-words.next */
const NEXT = 1;

/** @hime5 mdlct.shell-words.stray-errors */
const STRAY_ERRORS: readonly string[] = ["unterminated", "unexpected token"];

/** @hime5 mdlct.shell-words.placeholder */
const PLACEHOLDER = /(?<placeholder><(?!\s)[^<>\n]+(?<!\s)>)(?=\/)/u;

/** @hime5 mdlct.shell-words.pieces-per-placeholder */
const PIECES_PER_PLACEHOLDER = 2;

/** @hime5 mdlct.shell-words.ascii-size */
const ASCII_SIZE = 128;

/** @hime5 mdlct.shell-words.private-use-start */
const PRIVATE_USE_START = 57_344;

/** @hime5 mdlct.shell-words.disguises */
const DISGUISES = Arr.makeBy(
  ASCII_SIZE,
  (code) => [String.fromCodePoint(code), String.fromCodePoint(PRIVATE_USE_START + code)] as const,
);

/** @hime5 mdlct.shell-words.disguised */
const DISGUISED: ReadonlyMap<string, string> = new Map(DISGUISES);

/** @hime5 mdlct.shell-words.shown */
const SHOWN: ReadonlyMap<string, string> = new Map(
  pipe(
    DISGUISES,
    Arr.map(([letter, disguise]) => [disguise, letter] as const),
  ),
);

/**
 * @hime5 mdlct.shell-words.shell-word
 * @internal
 */
export interface ShellWord {
  readonly value: string;
  readonly at: number;
}

const respelled =
  (letters: ReadonlyMap<string, string>) =>
  (text: string): string =>
    pipe(
      Arr.fromIterable(text),
      Arr.map((letter) => letters.get(letter) ?? letter),
      Arr.join(""),
    );

const shown = respelled(SHOWN);

const disguised = (source: string): string =>
  pipe(
    Str.split(source, PLACEHOLDER),
    Arr.map((piece, index) => {
      if (index % PIECES_PER_PLACEHOLDER === START) {
        return piece;
      }
      return respelled(DISGUISED)(piece);
    }),
    Arr.join(""),
  );

const strayIn = ({ errors = [] }: ParsedScript): Option.Option<number> =>
  pipe(
    errors,
    Arr.findFirst(({ message }) => startsWithAny(STRAY_ERRORS)(message)),
    Option.map(({ pos }) => pos),
  );

const nodesIn = (script: ParsedScript): readonly SyntaxNode[] => {
  const nodes: SyntaxNode[] = [script];
  for (const node of nodes) {
    if (node.type !== "HereDocBody") {
      forEachChild(node, (child) => {
        nodes.push(child);
      });
    }
  }
  return nodes;
};

const movedBy =
  (by: number) =>
  ({ value, at }: ShellWord): ShellWord => ({ value, at: at + by });

const wordsAt =
  (wordsInside: (source: string) => readonly ShellWord[]) =>
  (node: SyntaxNode): readonly ShellWord[] => {
    if (node.type === "Word") {
      return [{ value: node.value, at: node.pos }];
    }
    if (node.type === "HereDocBody") {
      return pipe(wordsInside(node.text), Arr.map(movedBy(node.pos)));
    }
    return [];
  };

const wordsIn = (source: string): readonly ShellWord[] =>
  pipe(
    Arr.unfold(START, (from) =>
      pipe(
        Option.liftPredicate(from, (at) => at < source.length),
        Option.map((at) => {
          const rest = Str.slice(at)(source);
          const script = parse(rest);
          const end = Option.getOrElse(strayIn(script), () => rest.length);
          const words = pipe(
            nodesIn(script),
            Arr.flatMap(wordsAt(wordsIn)),
            Arr.filter((word) => word.at < end),
            Arr.map(movedBy(at)),
          );
          return [words, at + end + NEXT] as const;
        }),
      ),
    ),
    Arr.flatten,
  );

/** @internal */
export const shellWordsIn = (source: string): readonly ShellWord[] => {
  const readable = disguised(source);
  const words = pipe(
    wordsIn(readable),
    Arr.sortWith(({ at }) => at, Order.Number),
  );
  if (readable === source) {
    return words;
  }
  return pipe(
    words,
    Arr.map(({ value, at }) => ({ value: shown(value), at })),
  );
};
