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

/** @hime5 intent-book.render-markdown.second-depth Outline level of section headings listed in the page's table of contents. */
const SECOND_DEPTH = 2;

/** @hime5 intent-book.render-markdown.third-depth Outline level of subsection headings listed in the page's table of contents. */
const THIRD_DEPTH = 3;

/** @hime5 intent-book.render-markdown.one-node Number of tree children removed when a title is taken out or a table is replaced by its wrapper. */
const ONE_NODE = 1;

export interface Heading {
  readonly depth: typeof SECOND_DEPTH | typeof THIRD_DEPTH;
  readonly id: string;
  readonly text: string;
}

export interface RenderedMarkdown {
  readonly tree: Root;
  readonly title: Option.Option<string>;
  readonly headings: readonly Heading[];
}

export type LinkResolver = (href: string) => Option.Option<string>;

const taggedError = Schema.TaggedError;

export class MarkdownRenderError extends taggedError<
  MarkdownRenderError,
  { readonly brand: unique symbol }
>()("MarkdownRenderError", { reason: Schema.String }) {}

/** @hime5 intent-book.render-markdown.severity Matches a subsection that opens with a severity word, so the page can badge it. */
const SEVERITY = /^(?<word>CRITICAL|HIGH|MEDIUM|LOW)\b/u;

/** @hime5 intent-book.render-markdown.scheme Matches links that already carry a scheme, are protocol-relative or point to an anchor, which are left unresolved. */
const SCHEME = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/iu;

/** @hime5 intent-book.render-markdown.anchor-or-protocol-relative Matches in-page anchors and protocol-relative links, which stay even without an allowed scheme. */
const ANCHOR_OR_PROTOCOL_RELATIVE = /^(?:\/\/|#)/u;

/** @hime5 intent-book.render-markdown.second-level Element name of section headings. */
const SECOND_LEVEL = "h2";

/** @hime5 intent-book.render-markdown.third-level Element name of subsection headings, also checked for severity words. */
const THIRD_LEVEL = "h3";

/** @hime5 intent-book.render-markdown.title-level Element name of the heading taken out as the page title. */
const TITLE_LEVEL = "h1";

/** @hime5 intent-book.render-markdown.anchor Element name of links rewritten or removed when unsafe. */
const ANCHOR = "a";

/** @hime5 intent-book.render-markdown.table Element name of tables that get a scrolling wrapper. */
const TABLE = "table";

/** @hime5 intent-book.render-markdown.safe-scheme Link schemes kept in the output; any other scheme, such as javascript, is dropped. */
const SAFE_SCHEME = /^(?:https?|mailto):/iu;

/** @hime5 intent-book.render-markdown.scroll-class Class of the wrapper that lets wide tables scroll sideways. */
const SCROLL_CLASS = "table-scroll";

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

const elementsOf = (tree: Root, tagName: string): readonly Element[] => {
  const found: Element[] = [];
  visit(tree, "element", (node: Element) => {
    if (node.tagName === tagName) {
      found.push(node);
    }
  });
  return found;
};

const severityOf = (node: Element): Option.Option<string> =>
  pipe(
    textOf(node),
    Str.match(SEVERITY),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "word")),
    Option.map(Str.toLowerCase),
  );

const stringProperty = (node: Element, key: string): Option.Option<string> =>
  pipe(Option.fromNullishOr(node.properties[key]), Option.filter(Predicate.isString));

const markSeverity = (tree: Root): void => {
  for (const node of elementsOf(tree, THIRD_LEVEL)) {
    for (const severity of Option.toArray(severityOf(node))) {
      node.properties = { ...node.properties, dataSeverity: severity };
    }
  }
};

const resolvedHref = (node: Element, resolveLink: LinkResolver): Option.Option<string> =>
  pipe(
    stringProperty(node, "href"),
    Option.filter((href) => !SCHEME.test(href)),
    Option.flatMap(resolveLink),
  );

/** @hime5 intent-book.render-markdown.blob Path part of a GitHub address that shows a file in the browser. */
const BLOB = "/blob/HEAD/";

/** @hime5 intent-book.render-markdown.raw Path part of a GitHub address that serves the raw file, used so images load. */
const RAW = "/raw/HEAD/";

/** @hime5 intent-book.render-markdown.image Element name of images whose relative sources are rewritten. */
const IMAGE = "img";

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

const rewriteLinks = (tree: Root, resolveLink: LinkResolver): void => {
  for (const node of elementsOf(tree, ANCHOR)) {
    for (const target of Option.toArray(resolvedHref(node, resolveLink))) {
      node.properties = { ...node.properties, href: target };
    }
  }
};

const isUnsafeHref = (href: string): boolean =>
  SCHEME.test(href) && !SAFE_SCHEME.test(href) && !ANCHOR_OR_PROTOCOL_RELATIVE.test(href);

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

const isTitle = (node: RootContent): boolean =>
  node.type === "element" && node.tagName === TITLE_LEVEL;

const takeTitle = (tree: Root): Option.Option<string> =>
  pipe(
    tree.children,
    Arr.findFirstIndex(isTitle),
    Option.map((position) => {
      const [removed] = tree.children.splice(position, ONE_NODE);
      return textOf(removed);
    }),
  );

const headingOf = (node: Element, depth: Heading["depth"]): Option.Option<Heading> =>
  pipe(
    stringProperty(node, "id"),
    Option.filter((id) => id !== ""),
    Option.map((id) => ({ depth, id, text: textOf(node) })),
  );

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
