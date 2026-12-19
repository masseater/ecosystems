import { hasExtension } from "@r_masseater/quinvaro";
import type { TxtParentNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Match, Option, Order, String as Str, pipe } from "effect";

import { maskedSource, outermost } from "#/masked-source.ts";
import type { Inline } from "#/masked-source.ts";
import { sentenceRanges } from "#/sentence-ranges.ts";
import type { Range } from "#/sentence-ranges.ts";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.extensions */
const EXTENSIONS = [
  ".md",
  ".mdx",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".rs",
  ".css",
  ".html",
  ".txt",
  ".sh",
  ".typ",
  ".cs",
  ".lock",
  ".sql",
  ".svg",
  ".xml",
  ".csv",
  ".ini",
  ".env",
] as const;

const alternation = (extensions: readonly string[]): string =>
  pipe(extensions, Arr.map(Str.replace(".", "[.]")), Arr.join("|"));

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.file-name */
const FILE_NAME = new RegExp(
  String.raw`(?<![\w/.~-])[\w@.~/-]*[\w-](?:${alternation(EXTENSIONS)})(?![\w-])`,
  "giu",
);

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.located */
const LOCATED = /^\s*にあ(?:る|ります)$/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.separator */
const SEPARATOR = /^\s*[、と]\s*$/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.trailing-symbols */
const TRAILING_SYMBOLS = /[\s。．.！!？?」』）)】]+$/u;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.topic */
const TOPIC = "は";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.clause-break */
const CLAUSE_BREAK = "、";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.opaque-mark */
const OPAQUE_MARK = "\u{E001}";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-base */
const LINK_BASE = "file:///";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.message */
const MESSAGE =
  "内容の置き場所を「〜は〜にある」と書くのは不自然な日本語です。「〜は [ファイル] に書いてある」「〜は [ファイル] を読む」のように、動詞で書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.piece */
interface Piece {
  readonly text: string;
  readonly ref: boolean;
}

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.ref-piece */
const REF_PIECE: Piece = { text: "", ref: true };

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.empty-piece */
const EMPTY_PIECE: Piece = { text: "", ref: false };

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.by-start */
const BY_START = Order.mapInput(Order.Number, ([start]: Range) => start);

const isFileName = (path: string): boolean => hasExtension(EXTENSIONS)(Str.toLowerCase(path));

const isFileLink = (url: string): boolean =>
  !URL.canParse(url) && isFileName(new URL(url, LINK_BASE).pathname);

const isOpaque = (node: Inline): boolean =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      Code: () => true,
      Html: () => true,
      Image: () => true,
      ImageReference: () => true,
      Link: () => true,
      LinkReference: () => true,
    }),
    Match.orElse(() => false),
  );

const isRef = (node: Inline): boolean =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      Code: (code) => isFileName(code.value),
      Link: (link) => isFileLink(link.url),
    }),
    Match.orElse(() => false),
  );

const relative =
  ([base]: Range) =>
  ({ range: [start, end] }: Inline): Range => [start - base, end - base];

const matchRange = (match: Readonly<RegExpMatchArray>): Option.Option<Range> => {
  const [found] = match;
  return Option.map(Option.fromNullishOr(match.index), (start): Range => [
    start,
    start + found.length,
  ]);
};

const bareRefs = (text: string): readonly Range[] =>
  pipe(Arr.fromIterable(Str.matchAll(FILE_NAME)(text)), Arr.map(matchRange), Arr.getSomes);

const textPiece = (text: string, [start, end]: Range): Piece => ({
  text: Str.slice(start, end)(text),
  ref: false,
});

const piecesOf = (text: string, refs: readonly Range[], [start, end]: Range): readonly Piece[] =>
  pipe(
    refs,
    Arr.findFirst(([from, to]) => from >= start && to <= end),
    Option.match({
      onNone: (): readonly Piece[] => [textPiece(text, [start, end])],
      onSome: ([from, to]): readonly Piece[] => [
        textPiece(text, [start, from]),
        REF_PIECE,
        ...piecesOf(text, refs, [to, end]),
      ],
    }),
  );

const skipChain = (rest: readonly Piece[]): readonly Piece[] => {
  const [separator = EMPTY_PIECE, previous = EMPTY_PIECE, ...more] = rest;
  if (previous.ref && SEPARATOR.test(separator.text)) {
    return skipChain(more);
  }
  return rest;
};

const appendPiece = (
  clauses: Arr.NonEmptyReadonlyArray<Piece>,
  piece: Piece,
): Arr.NonEmptyArray<Piece> => {
  const [first, ...rest] = Str.split(piece.text, CLAUSE_BREAK);
  const current = Arr.lastNonEmpty(clauses);
  const joined: Piece = { text: `${current.text}${first}`, ref: current.ref || piece.ref };
  const started = pipe(
    rest,
    Arr.map((text): Piece => ({ text, ref: false })),
  );
  return Arr.appendAll(Arr.append(Arr.initNonEmpty(clauses), joined), started);
};

const lastClause = (head: readonly Piece[]): Option.Option<Piece> =>
  pipe(
    Arr.reduce(head, Arr.of(EMPTY_PIECE), appendPiece),
    Arr.filter(({ text, ref }) => ref || Str.isNonEmpty(Str.trim(text))),
    Arr.last,
  );

const isLocatedAtFile = (pieces: readonly Piece[]): boolean => {
  const [tail = EMPTY_PIECE, last = EMPTY_PIECE, ...rest] = Arr.reverse(pieces);
  return (
    last.ref &&
    LOCATED.test(Str.replace(TRAILING_SYMBOLS, "")(tail.text)) &&
    pipe(
      Arr.reverse(skipChain(rest)),
      lastClause,
      Option.exists(({ text, ref }) => !ref && Str.includes(TOPIC)(text)),
    )
  );
};

const violations = (source: string, paragraph: TxtParentNode): readonly Range[] => {
  const opaque = outermost(paragraph, Option.liftPredicate(isOpaque));
  const masks = pipe(
    opaque,
    Arr.map((node) => ({ range: node.range, mark: OPAQUE_MARK })),
  );
  const text = maskedSource(source, paragraph.range, masks);
  const nodeRefs = pipe(opaque, Arr.filter(isRef), Arr.map(relative(paragraph.range)));
  const refs = Arr.sort([...nodeRefs, ...bareRefs(text)], BY_START);
  return pipe(
    sentenceRanges(text),
    Arr.filter((range) => isLocatedAtFile(piecesOf(text, refs, range))),
  );
};

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.rule */
export const noNiAruFile: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, getSource, locator } = context;
  return {
    [Syntax.Paragraph]: (node): void => {
      for (const [start, end] of violations(getSource(node), node)) {
        report(node, new RuleError(MESSAGE, { padding: locator.range([start, end]) }));
      }
    },
  };
};
