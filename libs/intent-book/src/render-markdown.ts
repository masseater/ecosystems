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

/** @hime5 intent-book.render-markdown.second-depth */
const SECOND_DEPTH = 2;

/** @hime5 intent-book.render-markdown.third-depth */
const THIRD_DEPTH = 3;

/** @hime5 intent-book.render-markdown.one-node */
const ONE_NODE = 1;

/** @hime5 intent-book.render-markdown.heading */
export interface Heading {
  readonly depth: typeof SECOND_DEPTH | typeof THIRD_DEPTH;
  readonly id: string;
  readonly text: string;
}

/** @hime5 intent-book.render-markdown.rendered-markdown */
export interface RenderedMarkdown {
  readonly tree: Root;
  readonly title: Option.Option<string>;
  readonly headings: readonly Heading[];
}

/** @hime5 intent-book.render-markdown.link-resolver */
export type LinkResolver = (href: string) => Option.Option<string>;

const taggedError = Schema.TaggedError;

export class MarkdownRenderError extends taggedError<
  MarkdownRenderError,
  { readonly brand: unique symbol }
>()("MarkdownRenderError", { reason: Schema.String }) {}

/** @hime5 intent-book.render-markdown.severity */
const SEVERITY = /^(?<word>CRITICAL|HIGH|MEDIUM|LOW)\b/u;

const isAnchorOrProtocolRelative = (value: string): boolean =>
  Str.startsWith("//")(value) || Str.startsWith("#")(value);

const hasScheme = (value: string): boolean =>
  URL.canParse(value) || isAnchorOrProtocolRelative(value);

/** @hime5 intent-book.render-markdown.second-level */
const SECOND_LEVEL = "h2";

/** @hime5 intent-book.render-markdown.third-level */
const THIRD_LEVEL = "h3";

/** @hime5 intent-book.render-markdown.title-level */
const TITLE_LEVEL = "h1";

/** @hime5 intent-book.render-markdown.anchor */
const ANCHOR = "a";

/** @hime5 intent-book.render-markdown.table */
const TABLE = "table";

/** @hime5 intent-book.render-markdown.safe-scheme */
const SAFE_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:", "mailto:"]);

const hasSafeScheme = (value: string): boolean =>
  Option.exists(Option.liftThrowable((raw: string) => new URL(raw))(value), (url) =>
    SAFE_PROTOCOLS.has(url.protocol),
  );

/** @hime5 intent-book.render-markdown.scroll-class */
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
    Option.filter((href) => !hasScheme(href)),
    Option.flatMap(resolveLink),
  );

/** @hime5 intent-book.render-markdown.blob */
const BLOB = "/blob/HEAD/";

/** @hime5 intent-book.render-markdown.raw */
const RAW = "/raw/HEAD/";

/** @hime5 intent-book.render-markdown.image */
const IMAGE = "img";

const rewriteImages = (tree: Root, resolveLink: LinkResolver): void => {
  for (const node of elementsOf(tree, IMAGE)) {
    const target = pipe(
      stringProperty(node, "src"),
      Option.filter((src) => !hasScheme(src)),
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
  hasScheme(href) && !hasSafeScheme(href) && !isAnchorOrProtocolRelative(href);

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

const isElement = (node: RootContent): node is Element => node.type === "element";

const takeTitle = (tree: Root): Option.Option<string> =>
  pipe(
    tree.children,
    Arr.findFirst(isElement),
    Option.filter((first) => first.tagName === TITLE_LEVEL),
    Option.map((title) => {
      tree.children.splice(tree.children.indexOf(title), ONE_NODE);
      return textOf(title);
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

export const renderMarkdown = Effect.fn(function* renderMarkdown(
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
