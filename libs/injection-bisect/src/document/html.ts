import { Array as Arr, Match, Option, String as Str, pipe } from "effect";
import { parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";

import type { Parser, Span } from "./parser.ts";
import { PROSE } from "./prose.ts";
import { inSourceOrder, spansOf } from "./span-tree.ts";

/** Any node of the parse5 HTML tree. */
type Node = DefaultTreeAdapterMap["node"];

/** HTML element node of the parse5 tree, with attributes and source locations. */
type Element = DefaultTreeAdapterMap["element"];

/**
 * Matches a start tag, end tag, comment or doctype, which marks the text as markup.
 * @hime5 injection-bisect.html.tag
 */
const TAG = /<(?:[a-z][\w-]*[\s/>]|\/[a-z]|!--|!doctype)/iu;

/**
 * Width of the opening of an HTML comment, skipped so the span covers only its text.
 * @hime5 injection-bisect.html.comment-open
 */
const COMMENT_OPEN = "<!--".length;

/**
 * Width of the closing of an HTML comment, cut from the end of its span.
 * @hime5 injection-bisect.html.comment-close
 */
const COMMENT_CLOSE = "-->".length;

/**
 * Elements whose text is code, so it is split into lines rather than kept as one span.
 * @hime5 injection-bisect.html.line-by-line
 */
const LINE_BY_LINE = new Set(["script", "style"]);

/**
 * Attributes that hold styling or geometry rather than prose and are therefore never checked.
 * @hime5 injection-bisect.html.markup-attributes
 */
const MARKUP_ATTRIBUTES = new Set([
  "class",
  "style",
  "srcset",
  "sizes",
  "d",
  "points",
  "transform",
]);

/**
 * Matches the quote that may surround an attribute value in the source.
 * @hime5 injection-bisect.html.quote
 */
const QUOTE = /["']/u;

/**
 * Position used when a search for a character finds nothing.
 * @hime5 injection-bisect.html.not-found
 */
const NOT_FOUND = -1;

/**
 * Empty result for a node that contributes no text.
 * @hime5 injection-bisect.html.no-spans
 */
const NO_SPANS: readonly Span[] = [];

/** Splits a range of the text into one span for each non-blank line. */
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

/** Narrows an attribute's source range to its value, without the name, equals sign or quotes. */
const valueSpan = (text: string, { start, end }: Span): Span => {
  const equals =
    pipe(
      Str.slice(start)(text),
      Str.indexOf("="),
      Option.match({ onNone: () => NOT_FOUND, onSome: (at) => at + start }),
    ) + "=".length;
  const value = Str.slice(equals, end)(text);
  const leading = Option.getOrElse(Str.search(/\S/u)(value), () => NOT_FOUND) + equals;
  if (QUOTE.test(text[leading] ?? "")) {
    return { start: leading + "'".length, end: end - "'".length };
  }
  return { start: leading, end };
};

/**
 * Gives the value span of every attribute of an element that reads like prose and is not a markup
 * attribute.
 */
const attributeSpans = (text: string, element: Element): readonly Span[] =>
  pipe(
    element.attrs,
    Arr.flatMap(({ name, value }) =>
      Option.fromNullishOr(element.sourceCodeLocation).pipe(
        Option.flatMapNullishOr((location) => location.attrs),
        Option.flatMapNullishOr((attrs) => attrs[name]),
        Option.filter(() => !MARKUP_ATTRIBUTES.has(name) && PROSE.test(value)),
        Option.map(({ startOffset, endOffset }) =>
          valueSpan(text, { start: startOffset, end: endOffset }),
        ),
        Option.toArray,
      ),
    ),
  );

/** Gives the source range of a node when the parser recorded one. */
const locationOf = (node: Node): Option.Option<Span> =>
  Option.fromNullishOr(node.sourceCodeLocation).pipe(
    Option.map(({ startOffset, endOffset }) => ({ start: startOffset, end: endOffset })),
  );

/** Gives the tag name of a node's parent, or an empty string for a node without one. */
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

/**
 * Gives the text spans a node holds itself: comment text, non-blank text split by line inside
 * script and style, or attribute values.
 */
const ownSpans = (text: string, node: Node): readonly Span[] =>
  Match.value(node).pipe(
    Match.when({ nodeName: "#comment" }, (comment) =>
      Option.match(locationOf(comment), {
        onNone: () => NO_SPANS,
        onSome: ({ start, end }) => [{ start: start + COMMENT_OPEN, end: end - COMMENT_CLOSE }],
      }),
    ),
    Match.when({ nodeName: "#text", value: Match.string }, (textNode) =>
      locationOf(textNode).pipe(
        Option.filter(() => Str.trim(textNode.value) !== ""),
        Option.match({
          onNone: () => NO_SPANS,
          onSome: (span) => {
            if (LINE_BY_LINE.has(parentTagOf(textNode))) {
              return linesIn(text, span);
            }
            return [span];
          },
        }),
      ),
    ),
    Match.when({ attrs: Match.defined }, (element) => attributeSpans(text, element)),
    Match.orElse(() => NO_SPANS),
  );

/** Gives the child nodes of an HTML node, including the content of a template element. */
const childrenOf = (node: Node): readonly Node[] =>
  Match.value(node).pipe(
    Match.when({ content: Match.defined }, ({ content }) => content.childNodes),
    Match.when({ childNodes: Match.defined }, ({ childNodes }) => childNodes),
    Match.orElse(() => []),
  );

/** Collects the text spans of every node in an HTML tree. */
const spansIn = spansOf<Node>({ own: ownSpans, children: childrenOf });

/** Parses HTML with source locations and gives its non-blank text spans in source order. */
const htmlUnitsOf = (text: string): readonly Span[] => {
  const spans = pipe(
    spansIn(text, parse(text, { sourceCodeLocationInfo: true })),
    Arr.filter(({ start, end }) => pipe(text, Str.slice(start, end), Str.trim) !== ""),
  );
  return inSourceOrder(spans);
};

/**
 * Recognizes HTML and component templates such as Vue, Svelte and Astro and splits them into text,
 * comment and attribute units.
 * @hime5 injection-bisect.html.parser
 */
export const htmlParser: Parser = {
  format: "html",
  extensions: [".html", ".htm", ".xhtml", ".vue", ".svelte", ".astro"],
  accepts: (text) => TAG.test(text),
  unitsOf: (text) =>
    pipe(
      htmlUnitsOf(text),
      Arr.map(({ start, end }) => ({ kind: "prose", start, end })),
    ),
};
