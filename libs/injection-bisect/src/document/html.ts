import { Array as Arr, Match, Option, String as Str, pipe } from "effect";
import { parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";

import type { Parser, Span } from "./parser.ts";
import { PROSE } from "./prose.ts";
import { inSourceOrder, spansOf } from "./span-tree.ts";

type Node = DefaultTreeAdapterMap["node"];

type Element = DefaultTreeAdapterMap["element"];

/** @hime5 injection-bisect.html.tag Matches a start tag, end tag, comment or doctype, which marks the text as markup. */
const TAG = /<(?:[a-z][\w-]*[\s/>]|\/[a-z]|!--|!doctype)/iu;

/** @hime5 injection-bisect.html.comment-open Width of the opening of an HTML comment, skipped so the span covers only its text. */
const COMMENT_OPEN = "<!--".length;

/** @hime5 injection-bisect.html.comment-close Width of the closing of an HTML comment, cut from the end of its span. */
const COMMENT_CLOSE = "-->".length;

/** @hime5 injection-bisect.html.line-by-line Elements whose text is code, so it is split into lines rather than kept as one span. */
const LINE_BY_LINE = new Set(["script", "style"]);

/** @hime5 injection-bisect.html.markup-attributes Attributes that hold styling or geometry rather than prose and are therefore never checked. */
const MARKUP_ATTRIBUTES = new Set([
  "class",
  "style",
  "srcset",
  "sizes",
  "d",
  "points",
  "transform",
]);

/** @hime5 injection-bisect.html.quote Matches the quote that may surround an attribute value in the source. */
const QUOTE = /["']/u;

/** @hime5 injection-bisect.html.not-found Position used when a search for a character finds nothing. */
const NOT_FOUND = -1;

/** @hime5 injection-bisect.html.no-spans Empty result for a node that contributes no text. */
const NO_SPANS: readonly Span[] = [];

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

const childrenOf = (node: Node): readonly Node[] =>
  Match.value(node).pipe(
    Match.when({ content: Match.defined }, ({ content }) => content.childNodes),
    Match.when({ childNodes: Match.defined }, ({ childNodes }) => childNodes),
    Match.orElse(() => []),
  );

const spansIn = spansOf<Node>({ own: ownSpans, children: childrenOf });

const htmlUnitsOf = (text: string): readonly Span[] => {
  const spans = pipe(
    spansIn(text, parse(text, { sourceCodeLocationInfo: true })),
    Arr.filter(({ start, end }) => pipe(text, Str.slice(start, end), Str.trim) !== ""),
  );
  return inSourceOrder(spans);
};

/** @hime5 injection-bisect.html.parser Recognizes HTML and component templates such as Vue, Svelte and Astro and splits them into text, comment and attribute units. */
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
