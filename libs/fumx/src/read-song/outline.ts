import { Array as Arr, Option, pipe } from "effect";
import { GrammarUtils } from "langium";
import type { AstNode, CstNode } from "langium";

import type { Song as SongNode } from "#generated/langium/ast.ts";

import { commentsOf } from "./comments.ts";
import type { SourceComment } from "./comments.ts";
import { isNamed } from "./declarations.ts";
import type { Named } from "./declarations.ts";
import type { From } from "./problem.ts";
import { importedUriOf } from "./scope.ts";

/** Character offsets of a stretch of source text, from start up to end. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * A named declaration in a song and where its name is written, so editors can jump to or highlight
 * it.
 */
export interface NamedSpan {
  readonly type: Named["$type"];
  readonly name: string;
  readonly span: Span;
}

/** An imported file path and where it is written in the importing song. */
export interface ImportSpan {
  readonly path: string;
  readonly span: Span;
}

/**
 * Structure of a song file that stays available even when it fails to compile: title, declarations,
 * imports, loaded files and comments.
 */
export interface Outline {
  readonly title: Option.Option<Span>;
  readonly names: readonly NamedSpan[];
  readonly imports: readonly ImportSpan[];
  readonly files: readonly string[];
  readonly comments: readonly SourceComment[];
}

/**
 * Outline of a song whose syntax tree could not be read, holding nothing.
 * @hime5 fumx.outline.empty-outline
 */
export const emptyOutline: Outline = {
  title: Option.none(),
  names: [],
  imports: [],
  files: [],
  comments: [],
};

/** Offsets of a concrete syntax node in the source text. */
const spanOf: From<CstNode, Span> = (node) => ({ start: node.offset, end: node.end });

/** Locates where one property of a syntax node is written, if the source has it. */
const propertySpanOf: From<AstNode, From<string, Option.Option<Span>>> = (node) => (property) =>
  pipe(
    Option.fromNullishOr(GrammarUtils.findNodeForProperty(node.$cstNode, property)),
    Option.map(spanOf),
  );

/** Collects the declarations of a song that carry a name, with the position of each name. */
const namesOf: From<SongNode, readonly NamedSpan[]> = (song) =>
  pipe(
    song.declarations,
    Arr.filter(isNamed),
    Arr.flatMap((declaration) =>
      pipe(
        propertySpanOf(declaration)("name"),
        Option.map((span) => ({ type: declaration.$type, name: declaration.name, span })),
        Option.toArray,
      ),
    ),
  );

/** Collects the import statements of a song with the position of each path. */
const importsOf: From<SongNode, readonly ImportSpan[]> = (song) =>
  pipe(
    song.imports,
    Arr.flatMap((node) =>
      pipe(
        propertySpanOf(node)("path"),
        Option.map((span) => ({ path: importedUriOf(node).fsPath, span })),
        Option.toArray,
      ),
    ),
  );

/** Assembles the outline of a parsed song together with the files read while loading it. */
export const outlineOf: From<readonly string[], From<SongNode, Outline>> = (files) => (song) => ({
  title: propertySpanOf(song)("title"),
  names: namesOf(song),
  imports: importsOf(song),
  files,
  comments: commentsOf(song),
});
