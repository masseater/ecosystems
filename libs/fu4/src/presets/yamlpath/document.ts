import type { TreeShape } from "@r_masseater/quinvaro/tree";
import { pathAt } from "@r_masseater/quinvaro/tree";
import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { Source, SyntaxNode } from "#/config/index.ts";
import { anyWithin, descendants } from "#/presets/syntax/index.ts";
import { lineStartsOf } from "#/source/index.ts";

import { isAnchor, isComment, isContainer, isContent, namedWhere, parentOf } from "./nodes.ts";

/** @hime5 fu4.yamlpath-document.none */
const NONE = 0;

/** @hime5 fu4.yamlpath-document.name-start */
const NAME_START = 1;

/** @hime5 fu4.yamlpath-document.utf8-encoder */
const encoder = new TextEncoder();

/** @hime5 fu4.yamlpath-document.anchor */
export interface Anchor {
  readonly name: string;
  readonly start: number;
  readonly target: SyntaxNode;
}

/** @hime5 fu4.yamlpath-document.point */
export interface Point {
  readonly row: number;
  readonly column: number;
}

/** @hime5 fu4.yamlpath-document.document */
export interface Document {
  readonly text: string;
  readonly root: SyntaxNode;
  readonly top: SyntaxNode;
  readonly anchors: readonly Anchor[];
  readonly lineStarts: readonly number[];
}

const anchorOf = (anchor: SyntaxNode): Option.Option<Anchor> =>
  pipe(
    parentOf(anchor),
    Option.flatMap(namedWhere(isContent)),
    Option.map((target) => ({
      name: Str.slice(NAME_START)(anchor.text),
      start: anchor.start,
      target,
    })),
  );

const topOf = (root: SyntaxNode): Result.Result<SyntaxNode, string> =>
  pipe(
    namedWhere((child) => child.type === "document")(root),
    Option.flatMap(namedWhere(isContainer)),
    Result.fromOption(() => "document has no block_node or flow_node"),
  );

const hasError = anyWithin((node) => node.isError || node.isMissing);

/** @hime5 fu4.yamlpath-document.cache */
const cache = new WeakMap<Source, Result.Result<Document, string>>();

const build = (source: Source): Result.Result<Document, string> => {
  const root = Option.fromNullishOr(source.syntax);
  if (Option.isNone(root) || hasError(root.value)) {
    return Result.fail("input is not valid YAML");
  }
  return Result.map(topOf(root.value), (top) => ({
    text: source.text,
    root: root.value,
    top,
    anchors: pipe(
      descendants(root.value),
      Arr.filter(isAnchor),
      Arr.flatMap((anchor) => Option.toArray(anchorOf(anchor))),
    ),
    lineStarts: lineStartsOf(source.text),
  }));
};

export const documentOf = (source: Source): Result.Result<Document, string> =>
  cache.getOrInsertComputed(source, () => build(source));

export const resolveAnchor =
  (document: Document) =>
  (name: string, position: number): Option.Option<SyntaxNode> =>
    pipe(
      document.anchors,
      Arr.filter((anchor) => anchor.name === name && anchor.start < position),
      Arr.last,
      Option.map((anchor) => anchor.target),
    );

export const pointOf =
  (document: Document) =>
  (offset: number): Point => {
    const row = pipe(
      document.lineStarts,
      Arr.findLastIndex((start) => start <= offset),
      Option.getOrElse(() => NONE),
    );
    const start = Option.getOrElse(Arr.get(document.lineStarts, row), () => NONE);
    const column = encoder.encode(Str.slice(start, offset)(document.text)).length;
    return { row, column };
  };

/** @hime5 fu4.yamlpath.syntax-tree */
const SYNTAX_TREE: TreeShape<SyntaxNode> = {
  children: (node) => node.namedChildren,
  span: ({ start, end }) => ({ start, end }),
};

/** @hime5 fu4.yamlpath.one-node */
const ONE_NODE = 1;

const containing =
  (offset: number) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    Arr.last(Arr.drop(pathAt(SYNTAX_TREE)(node, offset), ONE_NODE));

export const offsetInsideComment =
  (document: Document) =>
  (offset: number): boolean =>
    Option.exists(containing(offset)(document.root), isComment);
