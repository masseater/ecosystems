import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { PhrasingContent } from "mdast";

import type { Marks } from "./marks.ts";

/** @hime5 calduren.site.inline.inline */
export type Inline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "strong"; readonly children: readonly Inline[] }
  | { readonly type: "em"; readonly children: readonly Inline[] }
  | { readonly type: "del"; readonly children: readonly Inline[] }
  | { readonly type: "link"; readonly href: string; readonly children: readonly Inline[] }
  | { readonly type: "image"; readonly src: string; readonly alt: string }
  | { readonly type: "footnote"; readonly number: number; readonly first: boolean }
  | { readonly type: "break" };

/** @hime5 calduren.site-inline.convert */
type Convert = (nodes: readonly PhrasingContent[]) => readonly Inline[];

/** @hime5 calduren.site.inline.first */
const FIRST = 0;
/** @hime5 calduren.site.inline.next */
const NEXT = 1;
/** @hime5 calduren.site.inline.wide */
const WIDE = /[^\p{ASCII}]/u;
/** @hime5 calduren.site.inline.line-break */
const LINE_BREAK = /[ \t]*\n[ \t]*/gu;
/** @hime5 calduren.site.inline.wide-line-break */
const WIDE_LINE_BREAK = /(?<=[^\p{ASCII}])[ \t]*\n[ \t]*|[ \t]*\n[ \t]*(?=[^\p{ASCII}])/gu;

const childrenOf = (node: Inline): Option.Option<readonly Inline[]> => {
  if ("children" in node) {
    return Option.some(node.children);
  }
  return Option.none();
};

const ownText = (node: Inline): string => {
  if (node.type === "text" || node.type === "code") {
    return node.text;
  }
  if (node.type === "image") {
    return node.alt;
  }
  return "";
};

export const plainText = (nodes: readonly Inline[]): string =>
  pipe(
    nodes,
    Arr.map((node) =>
      Option.match(childrenOf(node), { onNone: () => ownText(node), onSome: plainText }),
    ),
    Arr.join(""),
  );

const linkedTo = (href: Option.Option<string>, children: readonly Inline[]): readonly Inline[] =>
  Option.match(href, {
    onNone: () => children,
    onSome: (found) => [{ type: "link", href: found, children }],
  });

const convertReference = (
  node: PhrasingContent,
  marks: Marks,
  convert: Convert,
): Option.Option<readonly Inline[]> => {
  if (node.type === "linkReference") {
    const href = pipe(
      marks.definitionOf(node.identifier),
      Option.map(({ url }) => url),
    );
    return Option.some(linkedTo(href, convert(node.children)));
  }
  if (node.type === "imageReference") {
    return pipe(
      marks.definitionOf(node.identifier),
      Option.map(({ url }) => [{ type: "image", src: url, alt: node.alt ?? "" }]),
    );
  }
  if (node.type === "footnoteReference") {
    return pipe(
      marks.numberOf(node),
      Option.map((number) => [{ type: "footnote", number, first: marks.isFirst(node) }]),
    );
  }
  return Option.none();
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
  convert: Convert,
): Option.Option<readonly Inline[]> => {
  if (node.type === "strong") {
    return Option.some([{ type: "strong", children: convert(node.children) }]);
  }
  if (node.type === "emphasis") {
    return Option.some([{ type: "em", children: convert(node.children) }]);
  }
  if (node.type === "delete") {
    return Option.some([{ type: "del", children: convert(node.children) }]);
  }
  if (node.type === "link") {
    return Option.some([{ type: "link", href: node.url, children: convert(node.children) }]);
  }
  return Option.none();
};

const convertedWith = (marks: Marks): Convert => {
  const convert: Convert = Arr.flatMap((node) =>
    pipe(
      convertLeafNode(node),
      Option.orElse(() => convertContainerNode(node, convert)),
      Option.orElse(() => convertReference(node, marks, convert)),
      Option.getOrElse((): readonly Inline[] => []),
    ),
  );
  return convert;
};

const wideAt = (whole: string, at: number): string =>
  pipe(
    Str.at(at)(whole),
    Option.filter(() => at >= FIRST),
    Option.filter((char) => WIDE.test(char)),
    Option.getOrElse(() => ""),
  );

const joinedLines = (whole: string, from: number, text: string): string => {
  const before = wideAt(whole, from - NEXT);
  const after = wideAt(whole, from + text.length);
  const joined = pipe(
    `${before}${text}${after}`,
    Str.replaceAll(WIDE_LINE_BREAK, ""),
    Str.replaceAll(LINE_BREAK, " "),
  );
  return Str.slice(before.length, joined.length - after.length)(joined);
};

const joinSoftLines = (nodes: readonly Inline[]): readonly Inline[] => {
  const whole = plainText(nodes);
  const joinFrom = (from: number, list: readonly Inline[]): readonly [number, readonly Inline[]] =>
    Arr.mapAccum(list, from, (at, node): readonly [number, Inline] => {
      const next = at + plainText([node]).length;
      if (node.type === "text") {
        return [next, { type: "text", text: joinedLines(whole, at, node.text) }];
      }
      if ("children" in node) {
        const [, children] = joinFrom(at, node.children);
        return [next, { ...node, children }];
      }
      return [next, node];
    });
  const [, joined] = joinFrom(FIRST, nodes);
  return joined;
};

export const inlineOf = (nodes: readonly PhrasingContent[], marks: Marks): readonly Inline[] =>
  joinSoftLines(convertedWith(marks)(nodes));
