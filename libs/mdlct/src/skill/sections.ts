import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";

import { isSkillUrl } from "./reference.ts";
import type { SkillDocument } from "./skill-document.ts";

/** @hime5 mdlct.sections.section-depth */
const SECTION_DEPTH = 2;

/** @hime5 mdlct.sections.next-node */
const NEXT_NODE = 1;

/**
 * @hime5 mdlct.sections.prerequisites
 * @internal
 */
export const PREREQUISITES = "前提";

const isTitled = (heading: Heading, title: string): boolean =>
  heading.depth === SECTION_DEPTH && Str.trim(toString(heading)) === title;

const isSectionEnd = (node: RootContent): boolean =>
  node.type === "heading" && node.depth <= SECTION_DEPTH;

const isPrerequisites = (node: RootContent): node is Heading =>
  node.type === "heading" && isTitled(node, PREREQUISITES);

const sectionAfter = (tree: Root, index: number): readonly RootContent[] =>
  pipe(
    tree.children,
    Arr.drop(index + NEXT_NODE),
    Arr.takeWhile((node) => !isSectionEnd(node)),
  );

/** @internal */
export const skillUrlsIn = (node: RootContent): readonly string[] => {
  const urls: string[] = [];
  visit(node, "link", (link) => {
    urls.push(link.url);
  });
  return pipe(urls, Arr.filter(isSkillUrl));
};

/**
 * @hime5 mdlct.sections.prerequisite-section
 * @internal
 */
export interface PrerequisiteSection {
  readonly heading: Heading;
  readonly urls: readonly string[];
}

/** @internal */
export const prerequisitesOf = (document: SkillDocument): Option.Option<PrerequisiteSection> =>
  pipe(
    document.tree.children,
    Arr.findFirstIndex(isPrerequisites),
    Option.flatMap((index) =>
      pipe(
        document.tree.children,
        Arr.get(index),
        Option.filter(isPrerequisites),
        Option.map((heading) => ({
          heading,
          urls: pipe(sectionAfter(document.tree, index), Arr.flatMap(skillUrlsIn)),
        })),
      ),
    ),
  );
