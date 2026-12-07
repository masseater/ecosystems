import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Code, Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfm } from "micromark-extension-gfm";

import type { Parser, Span, Unit } from "./parser.ts";

/**
 * Matches headings, fences and links or images, the marks that make text look like Markdown.
 * @hime5 injection-bisect.markdown.signs
 */
const SIGNS = /^(?:#{1,6}\s|```|~~~)|!?\[[^\]\n]*\]\(/mu;

/**
 * Matches text that opens with a tag, which is HTML or XML rather than Markdown.
 * @hime5 injection-bisect.markdown.markup-start
 */
const MARKUP_START = /^\s*</u;

/**
 * Matches the fence line that opens a fenced code block, whose body is read without its fences.
 * @hime5 injection-bisect.markdown.fence
 */
const FENCE = /^\s*(?:```|~~~)/u;

/**
 * Line break that separates a fence or frontmatter delimiter from the body it wraps.
 * @hime5 injection-bisect.markdown.newline
 */
const NEWLINE = "\n";

/**
 * Name of the YAML frontmatter node, also the format its body is read as.
 * @hime5 injection-bisect.markdown.frontmatter
 */
const FRONTMATTER = "yaml";

/**
 * Children of a node that has none.
 * @hime5 injection-bisect.markdown.no-nodes
 */
const NO_NODES: readonly Nodes[] = [];

/** Detects Markdown text by its marks while rejecting text that starts with a tag. */
const looksLikeMarkdown = (text: string): boolean => SIGNS.test(text) && !MARKUP_START.test(text);

/** Offsets in the source a syntax node covers, when the parser recorded them. */
const spanOf = (node: Nodes): Option.Option<Span> =>
  Option.fromNullishOr(node.position).pipe(
    Option.flatMap(({ start, end }) =>
      Option.all({
        start: Option.fromNullishOr(start.offset),
        end: Option.fromNullishOr(end.offset),
      }),
    ),
  );

/** Narrows a fenced or delimited block to the lines between its opening and closing delimiters. */
const bodyOf = (text: string, { start, end }: Span): Span => {
  const opening = pipe(
    Str.slice(start)(text),
    Str.indexOf(NEWLINE),
    Option.map((at) => at + start + NEWLINE.length),
    Option.filter((at) => at <= end),
  );
  if (Option.isNone(opening)) {
    return { start: end, end };
  }
  const closing = pipe(
    Str.takeLeft(end)(text),
    Str.lastIndexOf(NEWLINE),
    Option.filter((at) => at >= opening.value),
  );
  return { start: opening.value, end: Option.getOrElse(closing, () => end) };
};

/** Drops the fences of a fenced code block and keeps an indented block as it is. */
const fencedBodyOf = (text: string, span: Span): Span => {
  if (FENCE.test(Str.slice(span.start, span.end)(text))) {
    return bodyOf(text, span);
  }
  return span;
};

/** Hands a code block body to the reader of its language. */
const codeUnits = (text: string, code: Code, span: Span): readonly Unit[] => [
  { kind: "nested", format: code.lang ?? "", ...fencedBodyOf(text, span) },
];

/** Child nodes of a syntax node, or none for a leaf. */
const childrenOf = (node: Nodes): readonly Nodes[] => {
  if ("children" in node) {
    return node.children;
  }
  return NO_NODES;
};

/**
 * Finds the images inside a node, whose alt text and URL are checked as a whole rather than as
 * sentences.
 */
const imagesIn = (node: Nodes): readonly Span[] => {
  if (node.type === "image" || node.type === "imageReference") {
    return Option.toArray(spanOf(node));
  }
  return pipe(
    childrenOf(node),
    Arr.flatMap((child) => imagesIn(child)),
  );
};

/** Splits a paragraph or heading into prose around its images and the images themselves. */
const blockUnits = (block: Nodes, span: Span): readonly Unit[] => {
  const images = imagesIn(block);
  const starts = [
    span.start,
    ...pipe(
      images,
      Arr.map(({ end }) => end),
    ),
  ];
  const ends = [
    ...pipe(
      images,
      Arr.map(({ start }) => start),
    ),
    span.end,
  ];
  return [
    ...Arr.zipWith(starts, ends, (start, end): Unit => ({ kind: "prose", start, end })),
    ...pipe(
      images,
      Arr.map(({ start, end }): Unit => ({ kind: "whole", start, end })),
    ),
  ];
};

/**
 * Node type and format of raw HTML in Markdown, which is read by the HTML reader.
 * @hime5 injection-bisect.markdown.html
 */
const HTML = "html";

/** Hands a span to the reader of another format. */
const nestedUnits = (format: string, span: Span): readonly Unit[] => [
  { kind: "nested", format, ...span },
];

/** Hands code, raw HTML and frontmatter to their own readers. */
const nestedIn = (text: string, node: Nodes, span: Span): Option.Option<readonly Unit[]> => {
  if (node.type === "code") {
    return Option.some(codeUnits(text, node, span));
  }
  if (node.type === HTML) {
    return Option.some(nestedUnits(HTML, span));
  }
  if (node.type === FRONTMATTER) {
    return Option.some(nestedUnits(FRONTMATTER, bodyOf(text, span)));
  }
  return Option.none();
};

/** Locates the prose of paragraphs, headings, table cells and definitions. */
const proseIn = (node: Nodes, span: Span): Option.Option<readonly Unit[]> => {
  if (node.type === "paragraph" || node.type === "heading") {
    return Option.some(blockUnits(node, span));
  }
  if (node.type === "tableCell" || node.type === "definition") {
    return Option.some([{ kind: "prose", ...span }]);
  }
  return Option.none();
};

/** Locates the checkable units of a node that is read on its own, nested or prose. */
const leafUnits = (text: string, node: Nodes, span: Span): Option.Option<readonly Unit[]> =>
  pipe(
    nestedIn(text, node, span),
    Option.orElse(() => proseIn(node, span)),
  );

/**
 * Walks the Markdown tree and collects the units of every node that is read, descending into
 * containers.
 */
const unitsIn = (text: string, node: Nodes): readonly Unit[] =>
  pipe(
    spanOf(node),
    Option.flatMap((span) => leafUnits(text, node, span)),
    Option.getOrElse(() =>
      pipe(
        childrenOf(node),
        Arr.flatMap((child) => unitsIn(text, child)),
      ),
    ),
  );

/** Parses GitHub Flavored Markdown with frontmatter and locates the units in it. */
const markdownUnitsOf = (text: string): readonly Unit[] =>
  unitsIn(
    text,
    fromMarkdown(text, {
      extensions: [gfm(), frontmatter(FRONTMATTER)],
      mdastExtensions: [...gfmFromMarkdown(), frontmatterFromMarkdown(FRONTMATTER)],
    }),
  );

/**
 * Reader for Markdown documents that checks prose and hands code, HTML and frontmatter to their own
 * readers.
 * @hime5 injection-bisect.markdown.parser
 */
export const markdownParser: Parser = {
  format: "markdown",
  extensions: [".md", ".markdown", ".mdx", ".mdown", ".mkd"],
  accepts: looksLikeMarkdown,
  unitsOf: markdownUnitsOf,
};
