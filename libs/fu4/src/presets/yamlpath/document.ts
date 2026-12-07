import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import type { Source, SyntaxNode } from "#/config/index.ts";
import { anyWithin, descendants } from "#/presets/syntax/index.ts";
import { lineStartsOf } from "#/source/index.ts";

import { isAnchor, isComment, isContainer, isContent, namedWhere, parentOf } from "./nodes.ts";

/**
 * Row and offset used when no earlier line start is found.
 * @hime5 fu4.yamlpath-document.none
 */
const NONE = 0;

/**
 * Offset past the ampersand that starts an anchor, where its name begins.
 * @hime5 fu4.yamlpath-document.name-start
 */
const NAME_START = 1;

/**
 * Turns text into UTF-8 so columns count bytes, as the original tool reports them.
 * @hime5 fu4.yamlpath-document.utf8-encoder
 */
const encoder = new TextEncoder();

/** A named YAML anchor with where it starts and the node it labels. */
export interface Anchor {
  readonly name: string;
  readonly start: number;
  readonly target: SyntaxNode;
}

/** A zero-based row and byte column in a document. */
export interface Point {
  readonly row: number;
  readonly column: number;
}

/** A parsed YAML source with its top node, anchors and line starts, ready for route queries. */
export interface Document {
  readonly text: string;
  readonly root: SyntaxNode;
  readonly top: SyntaxNode;
  readonly anchors: readonly Anchor[];
  readonly lineStarts: readonly number[];
}

/** Reads the name and labeled node of an anchor syntax node. */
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

/** Finds the top block or flow node of a YAML document. */
const topOf = (root: SyntaxNode): Result.Result<SyntaxNode, string> =>
  pipe(
    namedWhere((child) => child.type === "document")(root),
    Option.flatMap(namedWhere(isContainer)),
    Result.fromOption(() => "document has no block_node or flow_node"),
  );

/** Tells whether a syntax tree contains an error or missing node. */
const hasError = anyWithin((node) => node.isError || node.isMissing);

/**
 * Keeps each source's built document so repeated queries parse it once.
 * @hime5 fu4.yamlpath-document.cache
 */
const cache = new WeakMap<Source, Result.Result<Document, string>>();

/** Turns a parsed source into a queryable document, failing on invalid YAML. */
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

/** Gets the queryable document of a source, building it once. */
export const documentOf = (source: Source): Result.Result<Document, string> =>
  cache.getOrInsertComputed(source, () => build(source));

/** Finds the node labeled by the last anchor of a name defined before a position. */
export const resolveAnchor =
  (document: Document) =>
  (name: string, position: number): Option.Option<SyntaxNode> =>
    pipe(
      document.anchors,
      Arr.filter((anchor) => anchor.name === name && anchor.start < position),
      Arr.last,
      Option.map((anchor) => anchor.target),
    );

/** Turns a character offset into a row and byte column. */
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

/** Finds the deepest node that covers an offset. */
const containing =
  (offset: number) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    pipe(
      node.namedChildren,
      Arr.findFirst((child) => child.start <= offset && offset < child.end),
      Option.map((child) => Option.getOrElse(containing(offset)(child), () => child)),
    );

/** Tells whether an offset falls inside a YAML comment. */
export const offsetInsideComment =
  (document: Document) =>
  (offset: number): boolean =>
    Option.exists(containing(offset)(document.root), isComment);
