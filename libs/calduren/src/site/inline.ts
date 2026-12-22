import { Array as Arr, Option, pipe } from "effect";
import type { PhrasingContent, Root, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { toString } from "mdast-util-to-string";
import { gfm } from "micromark-extension-gfm";

/** @hime5 calduren.site.inline.inline */
export type Inline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "strong"; readonly children: readonly Inline[] }
  | { readonly type: "em"; readonly children: readonly Inline[] }
  | { readonly type: "del"; readonly children: readonly Inline[] }
  | { readonly type: "link"; readonly href: string; readonly children: readonly Inline[] }
  | { readonly type: "image"; readonly src: string; readonly alt: string }
  | { readonly type: "break" };

const parseGfm = (text: string): Root =>
  fromMarkdown(text, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });

const textInline = (value: string): readonly Inline[] => {
  if (value === "") {
    return [];
  }
  return [{ type: "text", text: value }];
};

const convertLeafNode = (node: PhrasingContent): Option.Option<readonly Inline[]> => {
  if (node.type === "text" || node.type === "html") {
    return Option.some([{ type: "text", text: node.value }]);
  }
  if (node.type === "inlineCode") {
    return Option.some([{ type: "code", text: node.value }]);
  }
  if (node.type === "image") {
    return Option.some([{ type: "image", src: node.url, alt: node.alt ?? "" }]);
  }
  if (node.type === "break") {
    return Option.some([{ type: "break" }]);
  }
  return Option.none();
};

const convertContainerNode = (
  node: PhrasingContent,
  recurse: (nodes: readonly PhrasingContent[]) => readonly Inline[],
): Option.Option<readonly Inline[]> => {
  if (node.type === "strong") {
    return Option.some([{ type: "strong", children: recurse(node.children) }]);
  }
  if (node.type === "emphasis") {
    return Option.some([{ type: "em", children: recurse(node.children) }]);
  }
  if (node.type === "delete") {
    return Option.some([{ type: "del", children: recurse(node.children) }]);
  }
  if (node.type === "link") {
    return Option.some([{ type: "link", href: node.url, children: recurse(node.children) }]);
  }
  return Option.none();
};

const convertPhrasing = (nodes: readonly PhrasingContent[]): readonly Inline[] =>
  pipe(
    nodes,
    Arr.flatMap((node) =>
      pipe(
        convertLeafNode(node),
        Option.orElse(() => convertContainerNode(node, convertPhrasing)),
        Option.getOrElse(() => textInline(toString(node))),
      ),
    ),
  );

const fromRootContent = (node: RootContent): readonly Inline[] => {
  if (node.type === "paragraph") {
    return convertPhrasing(node.children);
  }
  return textInline(toString(node));
};

export const parseInline = (text: string): readonly Inline[] => {
  const tree = parseGfm(text);
  const breakInline: readonly Inline[] = [{ type: "break" }];
  return pipe(tree.children, Arr.map(fromRootContent), Arr.intersperse(breakInline), Arr.flatten);
};

export const plainText = (text: string): string => toString(parseGfm(text));
