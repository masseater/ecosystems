import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Code, Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfm } from "micromark-extension-gfm";

import type { Parser, Span, Unit } from "./parser.ts";

/** @hime5 injection-bisect.markdown.signs Matches headings, fences and links or images, the marks that make text look like Markdown. */
const SIGNS = /^(?:#{1,6}\s|```|~~~)|!?\[[^\]\n]*\]\(/mu;

/** @hime5 injection-bisect.markdown.markup-start Matches text that opens with a tag, which is HTML or XML rather than Markdown. */
const MARKUP_START = /^\s*</u;

/** @hime5 injection-bisect.markdown.fence Matches the fence line that opens a fenced code block, whose body is read without its fences. */
const FENCE = /^\s*(?:```|~~~)/u;

/** @hime5 injection-bisect.markdown.newline Line break that separates a fence or frontmatter delimiter from the body it wraps. */
const NEWLINE = "\n";

/** @hime5 injection-bisect.markdown.frontmatter Name of the YAML frontmatter node, also the format its body is read as. */
const FRONTMATTER = "yaml";

/** @hime5 injection-bisect.markdown.no-nodes Children of a node that has none. */
const NO_NODES: readonly Nodes[] = [];

const looksLikeMarkdown = (text: string): boolean => SIGNS.test(text) && !MARKUP_START.test(text);

const spanOf = (node: Nodes): Option.Option<Span> =>
  Option.fromNullishOr(node.position).pipe(
    Option.flatMap(({ start, end }) =>
      Option.all({
        start: Option.fromNullishOr(start.offset),
        end: Option.fromNullishOr(end.offset),
      }),
    ),
  );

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

const fencedBodyOf = (text: string, span: Span): Span => {
  if (FENCE.test(Str.slice(span.start, span.end)(text))) {
    return bodyOf(text, span);
  }
  return span;
};

const codeUnits = (text: string, code: Code, span: Span): readonly Unit[] => [
  { kind: "nested", format: code.lang ?? "", ...fencedBodyOf(text, span) },
];

const childrenOf = (node: Nodes): readonly Nodes[] => {
  if ("children" in node) {
    return node.children;
  }
  return NO_NODES;
};

const imagesIn = (node: Nodes): readonly Span[] => {
  if (node.type === "image" || node.type === "imageReference") {
    return Option.toArray(spanOf(node));
  }
  return pipe(
    childrenOf(node),
    Arr.flatMap((child) => imagesIn(child)),
  );
};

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

/** @hime5 injection-bisect.markdown.html Node type and format of raw HTML in Markdown, which is read by the HTML reader. */
const HTML = "html";

const nestedUnits = (format: string, span: Span): readonly Unit[] => [
  { kind: "nested", format, ...span },
];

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

const proseIn = (node: Nodes, span: Span): Option.Option<readonly Unit[]> => {
  if (node.type === "paragraph" || node.type === "heading") {
    return Option.some(blockUnits(node, span));
  }
  if (node.type === "tableCell" || node.type === "definition") {
    return Option.some([{ kind: "prose", ...span }]);
  }
  return Option.none();
};

const leafUnits = (text: string, node: Nodes, span: Span): Option.Option<readonly Unit[]> =>
  pipe(
    nestedIn(text, node, span),
    Option.orElse(() => proseIn(node, span)),
  );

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

const markdownUnitsOf = (text: string): readonly Unit[] =>
  unitsIn(
    text,
    fromMarkdown(text, {
      extensions: [gfm(), frontmatter(FRONTMATTER)],
      mdastExtensions: [...gfmFromMarkdown(), frontmatterFromMarkdown(FRONTMATTER)],
    }),
  );

/** @hime5 injection-bisect.markdown.parser Reader for Markdown documents that checks prose and hands code, HTML and frontmatter to their own readers. */
export const markdownParser: Parser = {
  format: "markdown",
  extensions: [".md", ".markdown", ".mdx", ".mdown", ".mkd"],
  accepts: looksLikeMarkdown,
  unitsOf: markdownUnitsOf,
};
