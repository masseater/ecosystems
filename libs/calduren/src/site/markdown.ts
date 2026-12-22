import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Blockquote, Node, PhrasingContent, RootContent, Table, TableCell } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

import { plainText } from "./inline.ts";
import type { Align, Block, CalloutKind } from "./lines.ts";
import { listBlockOf } from "./list.ts";

/** @hime5 calduren.site.markdown.first */
const FIRST = 0;
/** @hime5 calduren.site.markdown.next */
const NEXT = 1;
/** @hime5 calduren.site.markdown.ascii-max */
const ASCII_MAX = 127;
/** @hime5 calduren.site.markdown.alert-kinds */
const ALERT_KINDS: ReadonlyMap<string, CalloutKind> = new Map([
  ["[!NOTE]", "note"],
  ["[!TIP]", "tip"],
  ["[!IMPORTANT]", "important"],
  ["[!WARNING]", "warning"],
  ["[!CAUTION]", "caution"],
]);

const isWideChar = (char: Option.Option<string>): boolean =>
  pipe(
    char,
    Option.flatMap(Str.codePointAt(FIRST)),
    Option.exists((code) => code > ASCII_MAX),
  );

const joinSoftLines = (text: string): string => {
  const lines = Str.split("\n")(text);
  return Arr.reduce(lines, "", (acc, line) => {
    const trimmed = Str.trim(line);
    if (Str.isEmpty(acc)) {
      return trimmed;
    }
    if (Str.isEmpty(trimmed)) {
      return acc;
    }
    const lastChar = Str.at(acc.length - NEXT)(acc);
    const firstChar = Str.at(FIRST)(trimmed);
    if (isWideChar(lastChar) || isWideChar(firstChar)) {
      return `${acc}${trimmed}`;
    }
    return `${acc} ${trimmed}`;
  });
};

const startOffsetOf = (node: Node): Option.Option<number> =>
  pipe(
    Option.fromUndefinedOr(node.position),
    Option.flatMap((position) => Option.fromUndefinedOr(position.start.offset)),
  );

const endOffsetOf = (node: Node): Option.Option<number> =>
  pipe(
    Option.fromUndefinedOr(node.position),
    Option.flatMap((position) => Option.fromUndefinedOr(position.end.offset)),
  );

const rawSlice = (source: string, node: Node): string =>
  pipe(
    Option.all([startOffsetOf(node), endOffsetOf(node)]),
    Option.match({
      onNone: () => "",
      onSome: ([start, end]) => Str.slice(start, end)(source),
    }),
  );

const rawChildrenSlice = (source: string, children: readonly PhrasingContent[]): string =>
  pipe(
    Option.all([Arr.head(children), Arr.last(children)]),
    Option.flatMap(([first, last]) => Option.all([startOffsetOf(first), endOffsetOf(last)])),
    Option.match({
      onNone: () => "",
      onSome: ([start, end]) => Str.slice(start, end)(source),
    }),
  );

const rawCellText = (source: string, cell: TableCell): string =>
  pipe(rawChildrenSlice(source, cell.children), Str.replaceAll(String.raw`\|`, "|"), Str.trim);

const alignOf = (value: "left" | "right" | "center" | null | undefined): Align => value ?? "none";

const rowCells = (source: string, cells: readonly TableCell[]): readonly string[] =>
  pipe(
    cells,
    Arr.map((cell) => rawCellText(source, cell)),
  );

const tableBlockOf = (source: string, node: Table): Block => {
  const align = pipe(
    node.align ?? [],
    Arr.map((value) => alignOf(value)),
  );
  const [headRow, ...bodyRows] = node.children;
  const head = pipe(
    Option.fromUndefinedOr(headRow),
    Option.match({
      onNone: (): readonly string[] => [],
      onSome: (row) => rowCells(source, row.children),
    }),
  );
  const rows = pipe(
    bodyRows,
    Arr.map((row) => rowCells(source, row.children)),
  );
  return { type: "table", align, head, rows };
};

const stripQuotePrefix = (line: string): string => {
  const trimmed = Str.trimStart(line);
  if (Str.startsWith(">")(trimmed)) {
    return Str.trimStart(Str.slice(NEXT)(trimmed));
  }
  return line;
};

const calloutRestParagraph = (remainingLines: readonly string[]): readonly Block[] => {
  if (Arr.isReadonlyArrayNonEmpty(remainingLines)) {
    const stripped = pipe(remainingLines, Arr.map(stripQuotePrefix), Arr.join("\n"));
    return [{ type: "paragraph", text: joinSoftLines(stripped) }];
  }
  return [];
};

const blockquoteBlockOf = (
  source: string,
  node: Blockquote,
  convert: (children: readonly RootContent[]) => readonly Block[],
): Block => {
  const [first, ...tailNodes] = node.children;
  const firstParagraph = pipe(
    Option.fromUndefinedOr(first),
    Option.filter((child) => child.type === "paragraph"),
  );
  if (Option.isSome(firstParagraph)) {
    const [firstLineRaw, ...remainingLines] = Str.split("\n")(
      rawChildrenSlice(source, firstParagraph.value.children),
    );
    const marker = Str.toUpperCase(Str.trim(firstLineRaw));
    const kind = Option.fromUndefinedOr(ALERT_KINDS.get(marker));
    if (Option.isSome(kind)) {
      return {
        type: "callout",
        kind: kind.value,
        children: [...calloutRestParagraph(remainingLines), ...convert(tailNodes)],
      };
    }
  }
  return { type: "quote", children: convert(node.children) };
};

const convertLeafBlock = (source: string, node: RootContent): readonly Block[] => {
  if (node.type === "heading") {
    return [
      {
        type: "heading",
        level: node.depth,
        text: Str.trim(rawChildrenSlice(source, node.children)),
      },
    ];
  }
  if (node.type === "paragraph") {
    return [{ type: "paragraph", text: joinSoftLines(rawChildrenSlice(source, node.children)) }];
  }
  if (node.type === "code") {
    return [{ type: "code", lang: node.lang ?? "", text: node.value }];
  }
  if (node.type === "html") {
    return [{ type: "paragraph", text: Str.trim(rawSlice(source, node)) }];
  }
  return [];
};

const convertNode = (
  source: string,
  node: RootContent,
  convert: (children: readonly RootContent[]) => readonly Block[],
): readonly Block[] => {
  if (node.type === "list") {
    return [listBlockOf(node, convert)];
  }
  if (node.type === "blockquote") {
    return [blockquoteBlockOf(source, node, convert)];
  }
  if (node.type === "table") {
    return [tableBlockOf(source, node)];
  }
  if (node.type === "thematicBreak") {
    return [{ type: "hr" }];
  }
  return convertLeafBlock(source, node);
};

const convertNodes = (source: string, nodes: readonly RootContent[]): readonly Block[] => {
  const convert = (children: readonly RootContent[]): readonly Block[] =>
    convertNodes(source, children);
  return pipe(
    nodes,
    Arr.flatMap((node) => convertNode(source, node, convert)),
  );
};

export const parseMarkdown = (source: string): readonly Block[] => {
  const normalized = Str.replaceAll("\r\n", "\n")(source);
  const tree = fromMarkdown(normalized, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });
  return convertNodes(normalized, tree.children);
};

const topHeading = (block: Block): Option.Option<string> => {
  if (block.type === "heading" && block.level === NEXT) {
    return Option.some(plainText(block.text));
  }
  return Option.none();
};

export const splitTitle = (
  blocks: readonly Block[],
  fallback: string,
): readonly [string, readonly Block[]] =>
  pipe(
    Arr.head(blocks),
    Option.flatMap(topHeading),
    Option.match({
      onNone: () => [fallback, blocks] as const,
      onSome: (title) => [title, Arr.drop(blocks, NEXT)] as const,
    }),
  );
