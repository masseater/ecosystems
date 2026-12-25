import type { TxtHeaderNode, TxtParagraphNode, TxtParentNode } from "@textlint/ast-node-types";
import { Array as Arr, Option, Order, Predicate, String as Str, pipe } from "effect";
import type { NonEmptyReadonlyArray } from "effect/Array";
import { SentenceSplitterSyntax, split, splitAST } from "sentence-splitter";
import type {
  SentencePairMarkContext,
  TxtParentNodeWithSentenceNodeContent,
  TxtSentenceNode,
} from "sentence-splitter";

import type { Morpheme, Tokenizer } from "#/morphemes/index.ts";

/** @hime5 textlint-rule-preset-ja.sentences.split-options */
const SPLIT_OPTIONS = { SeparatorParser: { separatorCharacters: ["。", "．", "！", "？"] } };

/** @hime5 textlint-rule-preset-ja.sentences.paragraph */
const PARAGRAPH = "Paragraph";

/** @hime5 textlint-rule-preset-ja.sentences.text-types */
const TEXT_TYPES: ReadonlySet<string> = new Set([
  SentenceSplitterSyntax.Str,
  SentenceSplitterSyntax.WhiteSpace,
  SentenceSplitterSyntax.Punctuation,
  "Break",
]);

/** @hime5 textlint-rule-preset-ja.sentences.skipped-types */
const SKIPPED_TYPES: ReadonlySet<string> = new Set(["Html", "Comment", "footnoteReference"]);

/** @hime5 textlint-rule-preset-ja.sentences.mark-width */
const MARK_WIDTH = 1;

/** @hime5 textlint-rule-preset-ja.sentences.no-shift */
const NO_SHIFT = 0;

/** @hime5 textlint-rule-preset-ja.sentences.symbol */
const SYMBOL = "記号";

/** @hime5 textlint-rule-preset-ja.sentences.comma */
const COMMA = "読点";

/** @hime5 textlint-rule-preset-ja.sentences.space */
const SPACE = "空白";

/** @hime5 textlint-rule-preset-ja.sentences.unknown */
const UNKNOWN = "UNKNOWN";

/** @hime5 textlint-rule-preset-ja.sentences.words */
const words = new Intl.Segmenter("ja", { granularity: "word" });

/** @hime5 textlint-rule-preset-ja.sentences.range */
export type Range = readonly [number, number];

/** @hime5 textlint-rule-preset-ja.sentences.pair */
export type Pair = SentencePairMarkContext;

/** @hime5 textlint-rule-preset-ja.sentences.inline */
export interface Inline {
  readonly type: string;
  readonly raw: string;
  readonly range: Range;
}

/** @hime5 textlint-rule-preset-ja.sentences.word */
export type Word =
  | { readonly kind: "morpheme"; readonly morpheme: Morpheme; readonly at: number }
  | { readonly kind: "node"; readonly node: Inline; readonly at: number };

/** @hime5 textlint-rule-preset-ja.sentences.leaf */
type Leaf =
  | { readonly kind: "text"; readonly start: number; readonly text: string }
  | { readonly kind: "node"; readonly node: Inline }
  | { readonly kind: "mark" };

type TextLeaf = Extract<Leaf, { readonly kind: "text" }>;

/** @hime5 textlint-rule-preset-ja.sentences.sentence */
export interface Sentence {
  readonly range: Range;
  readonly pairs: readonly Pair[];
  readonly leaves: readonly Leaf[];
}

/** @hime5 textlint-rule-preset-ja.sentences.tokenized-sentence */
export interface TokenizedSentence extends Pick<Sentence, "range" | "pairs"> {
  readonly words: readonly Word[];
}

/** @hime5 textlint-rule-preset-ja.sentences.search */
export interface Search {
  readonly whole: ReadonlySet<string>;
  readonly sought: readonly string[];
}

/** @hime5 textlint-rule-preset-ja.sentences.mark */
const MARK: Leaf = { kind: "mark" };

const isWordLike = (segment: Intl.SegmentData): boolean => Boolean(segment.isWordLike);

export const isSymbol = (morpheme: Morpheme): boolean =>
  morpheme.pos === SYMBOL ||
  (morpheme.word_type === UNKNOWN &&
    !pipe(Arr.fromIterable(words.segment(morpheme.surface_form)), Arr.some(isWordLike)));

export const isComma = (morpheme: Morpheme): boolean =>
  morpheme.pos === SYMBOL && morpheme.pos_detail_1 === COMMA;

export const isSpace = (morpheme: Morpheme): boolean =>
  morpheme.pos === SYMBOL && morpheme.pos_detail_1 === SPACE;

export const isTrailingSymbol = (morpheme: Morpheme): boolean =>
  isSymbol(morpheme) && !isComma(morpheme);

export const encloses = (pair: Pair, at: number): boolean => {
  const [open, close] = pair.range;
  return open < at && at < close;
};

const isParent = (node: Inline): node is TxtParentNode =>
  Predicate.hasProperty(node, "children") && Arr.isArray(node.children);

/** @hime5 textlint-rule-preset-ja.sentences.phrasing-parent */
type PhrasingParent = TxtParentNode & Pick<TxtParagraphNode, "children">;

const isOpened = (whole: ReadonlySet<string>, node: Inline): node is PhrasingParent =>
  !TEXT_TYPES.has(node.type) && isParent(node) && !whole.has(node.type);

const leavesOf =
  (whole: ReadonlySet<string>) =>
  (node: Inline): readonly Leaf[] => {
    const [start] = node.range;
    if (SKIPPED_TYPES.has(node.type)) {
      return [];
    }
    if (TEXT_TYPES.has(node.type)) {
      return [{ kind: "text", start, text: node.raw }];
    }
    if (isOpened(whole, node)) {
      return pipe(node.children, Arr.flatMap(leavesOf(whole)));
    }
    return [{ kind: "node", node }];
  };

const paragraphOf = ({
  raw,
  range,
  loc,
  children,
}: Pick<TxtParagraphNode, "raw" | "range" | "loc" | "children">): TxtParagraphNode => ({
  type: PARAGRAPH,
  raw,
  range,
  loc,
  children,
});

const isSentence = (node: TxtParentNodeWithSentenceNodeContent): node is TxtSentenceNode =>
  node.type === SentenceSplitterSyntax.Sentence;

const opened = (whole: ReadonlySet<string>, node: Inline): readonly TxtSentenceNode[] => {
  if (SKIPPED_TYPES.has(node.type) || !isOpened(whole, node)) {
    return [];
  }
  return pipe(splitAST(paragraphOf(node), SPLIT_OPTIONS).children, Arr.filter(isSentence));
};

const pairsOf =
  (whole: ReadonlySet<string>) =>
  (sentence: TxtSentenceNode): readonly Pair[] => [
    ...sentence.contexts,
    ...pipe(
      sentence.children,
      Arr.flatMap((node) => opened(whole, node)),
      Arr.flatMap(pairsOf(whole)),
    ),
  ];

const piecesOf = (leaf: TextLeaf, marks: readonly number[]): readonly Leaf[] => {
  const end = leaf.start + Str.length(leaf.text);
  const inside = pipe(
    marks,
    Arr.filter((mark) => leaf.start <= mark && mark < end),
  );
  const starts = [
    leaf.start,
    ...pipe(
      inside,
      Arr.map((mark) => mark + MARK_WIDTH),
    ),
  ];
  return pipe(
    starts,
    Arr.zipWith([...inside, end], (from, to): Leaf => ({
      kind: "text",
      start: from,
      text: Str.slice(from - leaf.start, to - leaf.start)(leaf.text),
    })),
    Arr.intersperse(MARK),
  );
};

const cutAt =
  (marks: readonly number[]) =>
  (leaf: Leaf): readonly Leaf[] => {
    if (leaf.kind !== "text") {
      return [leaf];
    }
    return piecesOf(leaf, marks);
  };

const isText = (leaf: Leaf): leaf is TextLeaf => leaf.kind === "text";

const isFilled = (leaf: Leaf): boolean => !isText(leaf) || Str.isNonEmpty(leaf.text);

const joined = (leaves: readonly TextLeaf[]): string =>
  pipe(
    leaves,
    Arr.map((leaf) => leaf.text),
    Arr.join(""),
  );

const morphemesOf = (
  tokenizer: Tokenizer,
  run: NonEmptyReadonlyArray<TextLeaf>,
): readonly Word[] => {
  const { start: at } = Arr.headNonEmpty(run);
  return pipe(
    tokenizer.tokenize(joined(run)),
    Arr.map((morpheme): Word => ({ kind: "morpheme", morpheme, at })),
  );
};

const wordsOfLeaf = (leaf: Leaf): readonly Word[] => {
  if (leaf.kind !== "node") {
    return [];
  }
  const [at] = leaf.node.range;
  return [{ kind: "node", node: leaf.node, at }];
};

const wordsIn = (tokenizer: Tokenizer, leaves: readonly Leaf[]): readonly Word[] =>
  Arr.flatten(
    Arr.chop(leaves, (rest): readonly [readonly Word[], readonly Leaf[]] => {
      const [run, after] = Arr.span(rest, isText);
      if (Arr.isReadonlyArrayNonEmpty(run)) {
        return [morphemesOf(tokenizer, run), after];
      }
      return [wordsOfLeaf(Arr.headNonEmpty(rest)), Arr.tailNonEmpty(rest)];
    }),
  );

export const tokenized =
  (tokenizer: Tokenizer) =>
  ({ range, pairs, leaves }: Sentence): TokenizedSentence => ({
    range,
    pairs,
    words: wordsIn(tokenizer, leaves),
  });

const holds =
  (sought: readonly string[]) =>
  ({ leaves }: Sentence): boolean => {
    const text = joined(pipe(leaves, Arr.filter(isText)));
    return pipe(
      sought,
      Arr.some((part) => Str.includes(part)(text)),
    );
  };

const mayHold = (sought: readonly string[], raw: string): boolean =>
  pipe(
    sought,
    Arr.some((part) =>
      pipe(
        Str.split(part, ""),
        Arr.every((char) => Str.includes(char)(raw)),
      ),
    ),
  );

const sentenceOf =
  (whole: ReadonlySet<string>, shift: number) =>
  (sentence: TxtSentenceNode): Sentence => {
    const pairs = pairsOf(whole)(sentence);
    const marks = pipe(
      pairs,
      Arr.flatMap((pair) => [...pair.range]),
      Arr.sortBy(Order.Number),
    );
    const leaves = pipe(
      sentence.children,
      Arr.flatMap(leavesOf(whole)),
      Arr.flatMap(cutAt(marks)),
      Arr.filter(isFilled),
    );
    const [start, end] = sentence.range;
    return { range: [start + shift, end + shift], pairs, leaves };
  };

const sentencesIn = (
  { whole, sought }: Search,
  nodes: readonly TxtParentNodeWithSentenceNodeContent[],
  shift: number,
): readonly Sentence[] =>
  pipe(nodes, Arr.filter(isSentence), Arr.map(sentenceOf(whole, shift)), Arr.filter(holds(sought)));

export const blockSentences = (
  search: Search,
  block: TxtParagraphNode | TxtHeaderNode,
): readonly Sentence[] => {
  if (!mayHold(search.sought, block.raw)) {
    return [];
  }
  const [start] = block.range;
  return sentencesIn(search, splitAST(paragraphOf(block), SPLIT_OPTIONS).children, -start);
};

const placedIn =
  (source: string, text: string) =>
  (from: number, sentence: Sentence): readonly [number, Sentence] => {
    const [start, end] = sentence.range;
    return pipe(
      Str.slice(from)(source),
      Str.indexOf(Str.slice(start, end)(text)),
      Option.match({
        onNone: () => [from, { ...sentence, range: [NO_SHIFT, source.length] }],
        onSome: (ahead) => {
          const at = from + ahead;
          const after = at + end - start;
          return [after, { ...sentence, range: [at, after] }];
        },
      }),
    );
  };

export const textSentences = (
  search: Search,
  text: string,
  source: string,
): readonly Sentence[] => {
  const from = pipe(
    Str.indexOf(text)(source),
    Option.getOrElse(() => NO_SHIFT),
  );
  const [, sentences] = Arr.mapAccum(
    sentencesIn(search, split(text, SPLIT_OPTIONS), NO_SHIFT),
    from,
    placedIn(source, text),
  );
  return sentences;
};
