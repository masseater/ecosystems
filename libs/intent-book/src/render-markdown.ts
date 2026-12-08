import rehypeShiki from "@shikijs/rehype";
import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  pipe,
  Record as Rec,
  Schema,
  String as Str,
} from "effect";
import type { Element, Root, RootContent } from "hast";
import { toString as textOf } from "mdast-util-to-string";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { CONTINUE, SKIP, visit } from "unist-util-visit";

/**
 * Outline level of section headings listed in the page's table of contents.
 * @hime5 intent-book.render-markdown.second-depth
 */
const SECOND_DEPTH = 2;

/**
 * Outline level of subsection headings listed in the page's table of contents.
 * @hime5 intent-book.render-markdown.third-depth
 */
const THIRD_DEPTH = 3;

/**
 * Number of tree children removed when a title is taken out or a table is replaced by its wrapper.
 * @hime5 intent-book.render-markdown.one-node
 */
const ONE_NODE = 1;

/** Entry of a page's table of contents, linking to an anchored heading. */
export interface Heading {
  readonly depth: typeof SECOND_DEPTH | typeof THIRD_DEPTH;
  readonly id: string;
  readonly text: string;
}

/**
 * Skill document turned into HTML, with its title taken out and its headings collected for
 * navigation.
 */
export interface RenderedMarkdown {
  readonly tree: Root;
  readonly title: Option.Option<string>;
  readonly headings: readonly Heading[];
}

/**
 * Maps a relative link in a skill document to its address in the built site, or to nothing when it
 * points outside.
 */
export type LinkResolver = (href: string) => Option.Option<string>;

/**
 * Alias of the schema error constructor so the failure class can extend it under a lint-friendly
 * name.
 */
const taggedError = Schema.TaggedError;

export class MarkdownRenderError extends taggedError<
  MarkdownRenderError,
  { readonly brand: unique symbol }
>()("MarkdownRenderError", { reason: Schema.String }) {}

/**
 * Matches a subsection that opens with a severity word, so the page can badge it.
 * @hime5 intent-book.render-markdown.severity
 */
const SEVERITY = /^(?<word>CRITICAL|HIGH|MEDIUM|LOW)\b/u;

/**
 * Matches links that already carry a scheme, are protocol-relative or point to an anchor, which are
 * left unresolved.
 * @hime5 intent-book.render-markdown.scheme
 */
const SCHEME = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/iu;

/**
 * Matches in-page anchors and protocol-relative links, which stay even without an allowed scheme.
 * @hime5 intent-book.render-markdown.anchor-or-protocol-relative
 */
const ANCHOR_OR_PROTOCOL_RELATIVE = /^(?:\/\/|#)/u;

/**
 * Element name of section headings.
 * @hime5 intent-book.render-markdown.second-level
 */
const SECOND_LEVEL = "h2";

/**
 * Element name of subsection headings, also checked for severity words.
 * @hime5 intent-book.render-markdown.third-level
 */
const THIRD_LEVEL = "h3";

/**
 * Element name of the heading taken out as the page title.
 * @hime5 intent-book.render-markdown.title-level
 */
const TITLE_LEVEL = "h1";

/**
 * Element name of links rewritten or removed when unsafe.
 * @hime5 intent-book.render-markdown.anchor
 */
const ANCHOR = "a";

/**
 * Element name of tables that get a scrolling wrapper.
 * @hime5 intent-book.render-markdown.table
 */
const TABLE = "table";

/**
 * Link schemes kept in the output; any other scheme, such as javascript, is dropped.
 * @hime5 intent-book.render-markdown.safe-scheme
 */
const SAFE_SCHEME = /^(?:https?|mailto):/iu;

/**
 * Class of the wrapper that lets wide tables scroll sideways.
 * @hime5 intent-book.render-markdown.scroll-class
 */
const SCROLL_CLASS = "table-scroll";

/**
 * Pipeline that parses GitHub-flavored Markdown into HTML with heading ids and highlighted code in
 * light and dark themes.
 */
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSlug)
  .use(rehypeShiki, {
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
    fallbackLanguage: "text",
    lazy: true,
    langs: [],
  });

/** Collects every element of a given tag in a tree. */
const elementsOf = (tree: Root, tagName: string): readonly Element[] => {
  const found: Element[] = [];
  visit(tree, "element", (node: Element) => {
    if (node.tagName === tagName) {
      found.push(node);
    }
  });
  return found;
};

/** Reads the severity word that opens a heading, if any. */
const severityOf = (node: Element): Option.Option<string> =>
  pipe(
    textOf(node),
    Str.match(SEVERITY),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "word")),
    Option.map(Str.toLowerCase),
  );

/** Reads a string-valued attribute of an element. */
const stringProperty = (node: Element, key: string): Option.Option<string> =>
  pipe(Option.fromNullishOr(node.properties[key]), Option.filter(Predicate.isString));

/** Marks subsections that start with a severity word so the page can style them. */
const markSeverity = (tree: Root): void => {
  for (const node of elementsOf(tree, THIRD_LEVEL)) {
    for (const severity of Option.toArray(severityOf(node))) {
      node.properties = { ...node.properties, dataSeverity: severity };
    }
  }
};

/** Resolves a relative link of an element to its address in the built site. */
const resolvedHref = (node: Element, resolveLink: LinkResolver): Option.Option<string> =>
  pipe(
    stringProperty(node, "href"),
    Option.filter((href) => !SCHEME.test(href)),
    Option.flatMap(resolveLink),
  );

/**
 * Path part of a GitHub address that shows a file in the browser.
 * @hime5 intent-book.render-markdown.blob
 */
const BLOB = "/blob/HEAD/";

/**
 * Path part of a GitHub address that serves the raw file, used so images load.
 * @hime5 intent-book.render-markdown.raw
 */
const RAW = "/raw/HEAD/";

/**
 * Element name of images whose relative sources are rewritten.
 * @hime5 intent-book.render-markdown.image
 */
const IMAGE = "img";

/** Points relative image sources at the raw files on GitHub. */
const rewriteImages = (tree: Root, resolveLink: LinkResolver): void => {
  for (const node of elementsOf(tree, IMAGE)) {
    const target = pipe(
      stringProperty(node, "src"),
      Option.filter((src) => !SCHEME.test(src)),
      Option.flatMap(resolveLink),
      Option.map(Str.replace(BLOB, RAW)),
    );
    for (const src of Option.toArray(target)) {
      node.properties = { ...node.properties, src };
    }
  }
};

/** Points relative links at their pages in the built site or their files on GitHub. */
const rewriteLinks = (tree: Root, resolveLink: LinkResolver): void => {
  for (const node of elementsOf(tree, ANCHOR)) {
    for (const target of Option.toArray(resolvedHref(node, resolveLink))) {
      node.properties = { ...node.properties, href: target };
    }
  }
};

/** Tells whether a link uses a scheme that could run code or leave the safe set. */
const isUnsafeHref = (href: string): boolean =>
  SCHEME.test(href) && !SAFE_SCHEME.test(href) && !ANCHOR_OR_PROTOCOL_RELATIVE.test(href);

/** Strips the target of links whose scheme is not allowed, keeping their text. */
const dropUnsafeLinks = (tree: Root): void => {
  for (const node of elementsOf(tree, ANCHOR)) {
    const unsafe = pipe(stringProperty(node, "href"), Option.filter(isUnsafeHref));
    if (Option.isSome(unsafe)) {
      node.properties = pipe(
        Rec.toEntries(node.properties),
        Arr.filter(([key]) => key !== "href"),
        Rec.fromEntries,
      );
    }
  }
};

/** Wraps each table in a focusable container so wide tables scroll instead of overflowing. */
const wrapTables = (tree: Root): void => {
  visit(tree, "element", (node: Element, position, parent) => {
    const place = Option.all({
      index: Option.fromNullishOr(position),
      parent: Option.fromNullishOr(parent),
    });
    if (node.tagName !== TABLE || Option.isNone(place)) {
      return CONTINUE;
    }
    const wrapper: Element = {
      type: "element",
      tagName: "div",
      properties: { className: [SCROLL_CLASS], tabIndex: 0 },
      children: [node],
    };
    place.value.parent.children.splice(place.value.index, ONE_NODE, wrapper);
    return SKIP;
  });
};

/** Tells whether a top-level node is the document's top heading. */
const isTitle = (node: RootContent): boolean =>
  node.type === "element" && node.tagName === TITLE_LEVEL;

/** Removes the first top heading from the tree and returns its text as the page title. */
const takeTitle = (tree: Root): Option.Option<string> =>
  pipe(
    tree.children,
    Arr.findFirstIndex(isTitle),
    Option.map((position) => {
      const [removed] = tree.children.splice(position, ONE_NODE);
      return textOf(removed);
    }),
  );

/** Builds a table-of-contents entry for a heading that has an id. */
const headingOf = (node: Element, depth: Heading["depth"]): Option.Option<Heading> =>
  pipe(
    stringProperty(node, "id"),
    Option.filter((id) => id !== ""),
    Option.map((id) => ({ depth, id, text: textOf(node) })),
  );

/** Collects section and subsection headings for the page's table of contents. */
const headingsOf = (tree: Root): readonly Heading[] => {
  const found: Heading[] = [];
  visit(tree, "element", (node: Element) => {
    if (node.tagName === SECOND_LEVEL) {
      found.push(...Option.toArray(headingOf(node, SECOND_DEPTH)));
    }
    if (node.tagName === THIRD_LEVEL) {
      found.push(...Option.toArray(headingOf(node, THIRD_DEPTH)));
    }
  });
  return found;
};

/**
 * Converts a skill document into a safe HTML tree with resolved links, its title and its outline.
 */
export const renderMarkdown = Effect.fn("renderMarkdown")(function* renderMarkdown(
  input: Readonly<{ body: string; resolveLink: LinkResolver }>,
) {
  const tree = yield* Effect.tryPromise({
    try: () => processor.run(processor.parse(input.body), input.body),
    catch: (cause) => MarkdownRenderError.make({ reason: globalThis.String(cause) }),
  });
  const title = takeTitle(tree);
  markSeverity(tree);
  rewriteLinks(tree, input.resolveLink);
  rewriteImages(tree, input.resolveLink);
  dropUnsafeLinks(tree);
  wrapTables(tree);
  const page: RenderedMarkdown = { tree, title, headings: headingsOf(tree) };
  return page;
});
