import { Array as Arr, Option, Record as Rec, Result, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import type {
  Comment,
  ConcreteFeature,
  Location,
  SymbolicLocation,
} from "#/presets/audit-workflows/finding-model.ts";
import { locateWithin, subfeature, subfeatureOf } from "#/presets/subfeature/index.ts";
import type { Subfeature } from "#/presets/subfeature/index.ts";
import {
  featureComments,
  pointOf,
  queryExact,
  queryKeyOnly,
  queryPretty,
  withLeadingWhitespace,
} from "#/presets/yamlpath/index.ts";
import type { Component, Document } from "#/presets/yamlpath/index.ts";

/**
 * Pattern of a zizmor ignore comment and the comma-separated audits it silences.
 * @hime5 fu4.location.ignore
 */
const IGNORE = /# zizmor: ignore\[(?<rules>.+)\](?:\s+.*)?$/u;

/** Starts a related location at the workflow root with an annotation. */
export const rootLocation = (annotation: string): SymbolicLocation => ({
  annotation,
  link: Option.none(),
  route: [],
  feature: { type: "normal" },
  kind: "related",
});

/** Descends a location into the given YAML keys or indices, dropping its link and subfeature. */
export const withKeys =
  (...keys: readonly Component[]) =>
  (location: SymbolicLocation): SymbolicLocation => ({
    ...location,
    link: Option.none(),
    route: [...location.route, ...keys],
    feature: { type: "normal" },
  });

/** Replaces the note a location shows. */
export const annotated =
  (annotation: string) =>
  (location: SymbolicLocation): SymbolicLocation => ({ ...location, annotation });

/** Narrows a location to a part of the node's text. */
export const withSubfeature =
  (part: Subfeature) =>
  (location: SymbolicLocation): SymbolicLocation => ({
    ...location,
    feature: { type: "subfeature", subfeature: part },
  });

/** Narrows a location to the first occurrence of some text inside its node. */
export const withinText = (text: string): ((location: SymbolicLocation) => SymbolicLocation) =>
  withSubfeature(subfeature(text));

/** Narrows a location to some text found from an offset inside its node. */
export const withinAt =
  (start: number) =>
  (text: string): ((location: SymbolicLocation) => SymbolicLocation) =>
    withSubfeature(subfeatureOf(start)(text));

/** Points a location at the mapping key alone instead of its value. */
export const keyOnly = (location: SymbolicLocation): SymbolicLocation => ({
  ...location,
  feature: { type: "key-only" },
});

/** Links a location to a documentation page. */
export const withUrl =
  (url: string) =>
  (location: SymbolicLocation): SymbolicLocation => ({ ...location, link: Option.some(url) });

/** Marks a location as the one a finding is reported at. */
export const primary = (location: SymbolicLocation): SymbolicLocation => ({
  ...location,
  kind: "primary",
});

/** Marks a location as one the report does not show. */
export const hidden = (location: SymbolicLocation): SymbolicLocation => ({
  ...location,
  kind: "hidden",
});

/** Converts a YAML comment node into a comment with its position. */
const commentOf =
  (document: Document) =>
  (node: SyntaxNode): Comment => ({
    raw: node.text,
    start: pointOf(document)(node.start),
    offset: node.start,
  });

/** Builds the text span of a feature with its positions, text and the comments attached to it. */
const concrete =
  (document: Document) =>
  (
    feature: SyntaxNode,
    span: { readonly start: number; readonly end: number },
    text: string,
  ): ConcreteFeature => ({
    start: pointOf(document)(span.start),
    end: pointOf(document)(span.end),
    startOffset: span.start,
    endOffset: span.end,
    text,
    comments: Arr.map(featureComments(document)(feature), commentOf(document)),
  });

/**
 * Resolves a symbolic location against the document into a text span, failing with why it cannot be
 * found.
 */
const located = (
  document: Document,
  location: SymbolicLocation,
): Result.Result<ConcreteFeature, string> => {
  const { feature } = location;
  if (feature.type === "subfeature") {
    return Result.flatMap(queryExact(document)(location.route), (found) =>
      found.pipe(
        Result.fromOption(
          () => `failed to extract exact feature for symbolic location: ${location.annotation}`,
        ),
        Result.flatMap((node) =>
          locateWithin(feature.subfeature)(node.text).pipe(
            Result.fromOption(() => "failed to locate subfeature"),
            Result.map((span) =>
              concrete(document)(
                node,
                { start: span.start + node.start, end: span.end + node.start },
                node.text,
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (feature.type === "key-only") {
    return Result.map(queryKeyOnly(document)(location.route), (node) =>
      concrete(document)(node, node, node.text),
    );
  }
  return Result.map(queryPretty(document)(location.route), (node) =>
    concrete(document)(node, node, withLeadingWhitespace(document)(node)),
  );
};

/** Pairs a symbolic location with the text span it resolves to. */
export const concretize =
  (document: Document) =>
  (location: SymbolicLocation): Result.Result<Location, string> =>
    Result.map(located(document, location), (found) => ({ symbolic: location, concrete: found }));

/** Tells whether a comment is a zizmor ignore that lists the given audit. */
export const commentIgnores =
  (ident: string) =>
  (comment: Comment): boolean =>
    pipe(
      Option.fromNullishOr(IGNORE.exec(comment.raw)),
      Option.flatMap((match) => Option.fromNullishOr(match.groups)),
      Option.flatMap(Rec.get("rules")),
      Option.exists((rules) =>
        pipe(
          Str.split(",")(rules),
          Arr.some((rule) => Str.trim(rule) === ident),
        ),
      ),
    );

/**
 * Hash sign that opens a YAML comment.
 * @hime5 fu4.location.leading-hash
 */
const LEADING_HASH = /^#/u;

/** Tells whether a comment has any text besides its hash sign. */
export const isMeaningful = (comment: Comment): boolean =>
  Str.isNonEmpty(Str.trim(Str.replace(LEADING_HASH, "")(comment.raw)));

/**
 * YAML comment from its hash to the end of the line.
 * @hime5 fu4.location.any-comment
 */
const ANY_COMMENT = /#.*$/u;

/**
 * Step from a row to the row after it.
 * @hime5 fu4.location.next-row
 */
const NEXT_ROW = 1;

/**
 * Width of the line break ending each row.
 * @hime5 fu4.location.newline
 */
const NEWLINE = 1;

/**
 * Index of the whole match in a regular expression result.
 * @hime5 fu4.location.whole
 */
const WHOLE = 0;

/**
 * Added to a row difference so both the first and last rows count.
 * @hime5 fu4.location.inclusive
 */
const INCLUSIVE = 1;

/** Finds the trailing comment on a row of the document, if any. */
const lineComment =
  (document: Document) =>
  (row: number): readonly Comment[] => {
    const start = Option.getOrElse(Arr.get(document.lineStarts, row), () => document.text.length);
    const next = Option.getOrElse(
      Arr.get(document.lineStarts, row + NEXT_ROW),
      () => document.text.length + NEWLINE,
    );
    const line = Str.trimEnd(Str.slice(start, next - NEWLINE)(document.text));
    return pipe(
      Option.fromNullishOr(ANY_COMMENT.exec(line)),
      Option.map((match) => ({
        raw: match[WHOLE],
        start: pointOf(document)(start + match.index),
        offset: start + match.index,
      })),
      Option.toArray,
    );
  };

/** Builds the text span for offsets in the document with the comments on every row it covers. */
export const spanFeature =
  (document: Document) =>
  (span: { readonly start: number; readonly end: number }): ConcreteFeature => {
    const start = pointOf(document)(span.start);
    const end = pointOf(document)(span.end);
    return {
      start,
      end,
      startOffset: span.start,
      endOffset: span.end,
      text: Str.slice(span.start, span.end)(document.text),
      comments: Arr.flatMap(
        Arr.makeBy(end.row - start.row + INCLUSIVE, (index) => start.row + index),
        lineComment(document),
      ),
    };
  };

/** Resolves a symbolic location by searching the whole document for a subfeature. */
export const subfeatureLocation =
  (document: Document) =>
  (symbolic: SymbolicLocation, part: Subfeature): Location => ({
    symbolic,
    concrete: locateWithin(part)(document.text).pipe(Option.getOrThrow, spanFeature(document)),
  });
