import { Array as Arr, Option, Predicate, pipe } from "effect";
import type { Root, Yaml } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { Extension, Handle, Options } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFootnoteFromMarkdown } from "mdast-util-gfm-footnote";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfmFootnote } from "micromark-extension-gfm-footnote";

declare module "mdast" {
  interface LinkData {
    destination?: number;
  }
  interface DefinitionData {
    destination?: number;
  }
}

/** @hime5 mdlct.markdown.last */
const LAST = -1;

/** @hime5 mdlct.markdown.nothing */
const NOTHING = 0;

/** @hime5 mdlct.markdown.angle-bracket */
const ANGLE_BRACKET = 1;

const destinationAfter = (skipped: number): Handle =>
  function record(token) {
    const node = this.stack.at(LAST);
    if (Predicate.isNotUndefined(node) && (node.type === "link" || node.type === "definition")) {
      node.data = { ...node.data, destination: token.start.offset + skipped };
    }
  };

/** @hime5 mdlct.markdown.destinations */
const destinations: Extension = {
  exit: {
    resourceDestinationRaw: destinationAfter(NOTHING),
    resourceDestinationLiteral: destinationAfter(ANGLE_BRACKET),
    definitionDestinationRaw: destinationAfter(NOTHING),
    definitionDestinationLiteral: destinationAfter(ANGLE_BRACKET),
  },
};

/** @hime5 mdlct.markdown.options */
const OPTIONS: Options = {
  extensions: [frontmatter(), gfmFootnote()],
  mdastExtensions: [frontmatterFromMarkdown(), gfmFootnoteFromMarkdown(), destinations],
};

/** @internal */
export const readMarkdown = (text: string): Root => fromMarkdown(text, OPTIONS);

/** @internal */
export const frontmatterIn = ({ children }: Root): Option.Option<Yaml> =>
  pipe(
    Arr.head(children),
    Option.filter((node): node is Yaml => node.type === "yaml"),
  );

/**
 * @hime5 mdlct.markdown.point
 * @internal
 */
export interface Point {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

/**
 * @hime5 mdlct.markdown.span
 * @internal
 */
export interface Span {
  readonly start: Point;
  readonly end: Point;
}

/** @hime5 mdlct.markdown.nowhere */
const NOWHERE: Point = { line: 1, column: 1, offset: 0 };

type Position = NonNullable<Yaml["position"]>;

const pointOf = ({ line, column, offset = NOWHERE.offset }: Position["start"]): Point => ({
  line,
  column,
  offset,
});

/** @internal */
export const spanOf = ({
  position: { start, end } = { start: NOWHERE, end: NOWHERE },
}: Pick<Yaml, "position">): Span => ({ start: pointOf(start), end: pointOf(end) });
