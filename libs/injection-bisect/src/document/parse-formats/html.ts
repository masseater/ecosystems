import { Array as Arr, Match, Option, String as Str, pipe } from "effect";
import { parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";

import { NO_DECODED } from "#/document/decoded.ts";
import type { Parser, Span, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";
import { QUOTE_MARKS } from "./quotes.ts";
import { htmlAttributeReferencesIn, htmlTextReferencesIn, withDecoded } from "./references.ts";
import { inSourceOrder } from "./span-tree.ts";

type Node = DefaultTreeAdapterMap["node"];

type Element = DefaultTreeAdapterMap["element"];

/** @hime5 injection-bisect.html.comment-open */
const COMMENT_OPEN = "<!--";

/** @hime5 injection-bisect.html.comment-close */
const COMMENT_CLOSE = "-->";

/** @hime5 injection-bisect.html.comment-bogus-close */
const COMMENT_BOGUS_CLOSE = ">";

/** @hime5 injection-bisect.html.line-by-line */
const LINE_BY_LINE = new Set(["script", "style"]);

/** @hime5 injection-bisect.html.raw-text-tags */
const RAW_TEXT_TAGS = new Set([
  "script",
  "style",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
]);

/** @hime5 injection-bisect.html.markup-attributes */
const MARKUP_ATTRIBUTES = new Set([
  "class",
  "style",
  "srcset",
  "sizes",
  "d",
  "points",
  "transform",
]);

/** @hime5 injection-bisect.html.not-found */
const NOT_FOUND = -1;

/** @hime5 injection-bisect.html.start */
const START = 0;

/** @hime5 injection-bisect.html.no-units */
const NO_UNITS: readonly Unit[] = [];

const hasExplicitMarkup = (node: Node): boolean => {
  if (
    node.nodeName !== "#document" &&
    node.nodeName !== "#text" &&
    "sourceCodeLocation" in node &&
    node.sourceCodeLocation !== null
  ) {
    return true;
  }
  if ("childNodes" in node) {
    return pipe(node.childNodes, Arr.some(hasExplicitMarkup));
  }
  return false;
};

const looksLikeHtml = (text: string): boolean =>
  hasExplicitMarkup(parse(text, { sourceCodeLocationInfo: true }));

const linesIn = (text: string, { start, end }: Span): readonly Span[] => {
  const spans: Span[] = [];
  let from = start;
  for (const line of pipe(text, Str.slice(start, end), Str.split("\n"))) {
    if (Str.trim(line) !== "") {
      spans.push({ start: from, end: from + line.length });
    }
    from += line.length + "\n".length;
  }
  return spans;
};

const leadingOffset = (value: string, trimmed: string): number => {
  if (Str.isEmpty(trimmed)) {
    return NOT_FOUND;
  }
  return value.length - trimmed.length;
};

const valueSpan = (text: string, { start, end }: Span): Span => {
  const equals =
    pipe(
      Str.slice(start)(text),
      Str.indexOf("="),
      Option.match({ onNone: () => NOT_FOUND, onSome: (at) => at + start }),
    ) + "=".length;
  const value = Str.slice(equals, end)(text);
  const trimmed = Str.trimStart(value);
  const leading = leadingOffset(value, trimmed) + equals;
  if (pipe(QUOTE_MARKS, Arr.contains(text[leading] ?? ""))) {
    return { start: leading + "'".length, end: end - "'".length };
  }
  return { start: leading, end };
};

const attributeUnits = (text: string, element: Element): readonly Unit[] =>
  pipe(
    element.attrs,
    Arr.flatMap(({ name, value }) =>
      Option.fromNullishOr(element.sourceCodeLocation).pipe(
        Option.flatMapNullishOr((location) => location.attrs),
        Option.flatMapNullishOr((attrs) => attrs[name]),
        Option.filter(() => !MARKUP_ATTRIBUTES.has(name) && PROSE.test(value)),
        Option.map(({ startOffset, endOffset }): Unit => {
          const span = valueSpan(text, { start: startOffset, end: endOffset });
          return withDecoded({ kind: "prose", ...span }, htmlAttributeReferencesIn(text, span));
        }),
        Option.toArray,
      ),
    ),
  );

const locationOf = (node: Node): Option.Option<Span> =>
  Option.fromNullishOr(node.sourceCodeLocation).pipe(
    Option.map(({ startOffset, endOffset }) => ({ start: startOffset, end: endOffset })),
  );

const parentTagOf = (node: Node): string =>
  Match.value(node).pipe(
    Match.when({ parentNode: Match.defined }, ({ parentNode }) =>
      Option.fromNullishOr(parentNode).pipe(
        Option.map(({ nodeName }) => nodeName),
        Option.getOrElse(() => ""),
      ),
    ),
    Match.orElse(() => ""),
  );

const commentData = (node: Node): string =>
  Match.value(node).pipe(
    Match.when({ data: Match.string }, ({ data }) => data),
    Match.orElse(() => ""),
  );

const normalCommentSpan = (bounded: Span, raw: string): Option.Option<Span> => {
  const contentEnd = Match.value(Str.endsWith(COMMENT_CLOSE)(raw)).pipe(
    Match.when(true, () => bounded.end - COMMENT_CLOSE.length),
    Match.when(false, () => bounded.end),
    Match.exhaustive,
  );
  const contentStart = bounded.start + COMMENT_OPEN.length;
  if (contentEnd <= contentStart) {
    return Option.none();
  }
  return Option.some({ start: contentStart, end: contentEnd });
};

const bogusCommentSpan = (bounded: Span, raw: string, data: string): Option.Option<Span> => {
  const closing = Match.value(Str.endsWith(COMMENT_BOGUS_CLOSE)(raw)).pipe(
    Match.when(true, () => COMMENT_BOGUS_CLOSE.length),
    Match.when(false, () => START),
    Match.exhaustive,
  );
  const contentEnd = bounded.end - closing;
  const contentStart = Option.match(Str.indexOf(data)(raw), {
    onNone: () => contentEnd - data.length,
    onSome: (at) => bounded.start + at,
  });
  const end = Math.min(contentStart + data.length, contentEnd);
  if (end <= contentStart) {
    return Option.none();
  }
  return Option.some({ start: contentStart, end });
};

const commentUnit = (text: string, node: Node): readonly Unit[] => {
  const data = commentData(node);
  if (Str.isEmpty(data)) {
    return NO_UNITS;
  }
  const bounded = Option.match(locationOf(node), {
    onNone: () => ({ start: START, end: text.length }),
    onSome: ({ start, end }) => ({ start, end: Math.min(end, text.length) }),
  });
  const raw = Str.slice(bounded.start, bounded.end)(text);
  const span = Match.value(Str.startsWith(COMMENT_OPEN)(raw)).pipe(
    Match.when(true, () => normalCommentSpan(bounded, raw)),
    Match.when(false, () => bogusCommentSpan(bounded, raw, data)),
    Match.exhaustive,
  );
  return Option.match(span, {
    onNone: () => NO_UNITS,
    onSome: ({ start, end }) => [{ kind: "prose", start, end }],
  });
};

const textUnits = (
  text: string,
  textNode: DefaultTreeAdapterMap["textNode"],
  span: Span,
): readonly Unit[] => {
  const parent = parentTagOf(textNode);
  if (LINE_BY_LINE.has(parent)) {
    return pipe(
      linesIn(text, span),
      Arr.map(({ start, end }): Unit => ({ kind: "prose", start, end })),
    );
  }
  const decoded = Match.value(RAW_TEXT_TAGS.has(parent)).pipe(
    Match.when(true, () => NO_DECODED),
    Match.when(false, () => htmlTextReferencesIn(text, span)),
    Match.exhaustive,
  );
  return [withDecoded({ kind: "prose", ...span }, decoded)];
};

const ownUnits = (text: string, node: Node): readonly Unit[] =>
  Match.value(node).pipe(
    Match.when({ nodeName: "#comment" }, (comment) => commentUnit(text, comment)),
    Match.when({ nodeName: "#text", value: Match.string }, (textNode) =>
      locationOf(textNode).pipe(
        Option.filter(() => Str.trim(textNode.value) !== ""),
        Option.match({
          onNone: () => NO_UNITS,
          onSome: (span) => textUnits(text, textNode, span),
        }),
      ),
    ),
    Match.when({ attrs: Match.defined }, (element) => attributeUnits(text, element)),
    Match.orElse(() => NO_UNITS),
  );

const childrenOf = (node: Node): readonly Node[] =>
  Match.value(node).pipe(
    Match.when({ content: Match.defined }, ({ content }) => content.childNodes),
    Match.when({ childNodes: Match.defined }, ({ childNodes }) => childNodes),
    Match.orElse(() => []),
  );

const unitsIn = (text: string, node: Node): readonly Unit[] => [
  ...ownUnits(text, node),
  ...pipe(
    childrenOf(node),
    Arr.flatMap((child) => unitsIn(text, child)),
  ),
];

const htmlUnitsOf = (text: string): readonly Unit[] => {
  const units = pipe(
    unitsIn(text, parse(text, { sourceCodeLocationInfo: true })),
    Arr.filter(({ start, end }) => pipe(text, Str.slice(start, end), Str.trim) !== ""),
  );
  return inSourceOrder(units);
};

/** @hime5 injection-bisect.html.parser */
export const htmlParser: Parser = {
  format: "html",
  extensions: [".html", ".htm", ".xhtml", ".vue", ".svelte", ".astro"],
  accepts: looksLikeHtml,
  unitsOf: htmlUnitsOf,
};
