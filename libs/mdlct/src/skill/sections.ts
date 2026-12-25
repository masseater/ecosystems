import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";

import { linksOf } from "./links.ts";
import { isSkillUrl } from "./reference.ts";

/** @hime5 mdlct.sections.section-depth */
const SECTION_DEPTH = 2;

/** @hime5 mdlct.sections.next-node */
const NEXT_NODE = 1;

/**
 * @hime5 mdlct.sections.prerequisites
 * @internal
 */
export const PREREQUISITES = "前提";

const isPrerequisites = (node: RootContent): boolean =>
  node.type === "heading" &&
  node.depth === SECTION_DEPTH &&
  Str.trim(toString(node)) === PREREQUISITES;

const isSectionEnd = (node: RootContent): boolean =>
  node.type === "heading" && node.depth <= SECTION_DEPTH;

const prerequisitesIn = ({ children }: Root): readonly RootContent[] =>
  pipe(
    children,
    Arr.findFirstIndex(isPrerequisites),
    Option.map((index) =>
      pipe(
        children,
        Arr.drop(index + NEXT_NODE),
        Arr.takeWhile((node) => !isSectionEnd(node)),
      ),
    ),
    Option.getOrElse((): readonly RootContent[] => []),
  );

/** @internal */
export const prerequisiteUrlsOf = (tree: Root): readonly string[] =>
  pipe(
    linksOf(tree, prerequisitesIn(tree)),
    Arr.map(({ url }) => url),
    Arr.filter(isSkillUrl),
  );
