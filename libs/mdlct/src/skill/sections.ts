import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";

import { isSkillUrl } from "./reference.ts";
import type { SkillDocument } from "./skill-document.ts";

/**
 * Heading level that opens a top section of a skill document.
 * @hime5 mdlct.sections.section-depth
 */
const SECTION_DEPTH = 2;

/**
 * Offset from a heading to the first node of its section.
 * @hime5 mdlct.sections.next-node
 */
const NEXT_NODE = 1;

/**
 * Japanese heading under which a skill lists the skills to read first.
 * @internal
 * @hime5 mdlct.sections.prerequisites
 */
export const PREREQUISITES = "前提";

/** Tells whether a heading opens a top section with a given title. */
const isTitled = (heading: Heading, title: string): boolean =>
  heading.depth === SECTION_DEPTH && Str.trim(toString(heading)) === title;

/** Tells whether a node is a heading that closes the current top section. */
const isSectionEnd = (node: RootContent): boolean =>
  node.type === "heading" && node.depth <= SECTION_DEPTH;

/** Finds the heading of the section that lists skills to read first. */
const isPrerequisites = (node: RootContent): node is Heading =>
  node.type === "heading" && isTitled(node, PREREQUISITES);

/** Nodes that belong to the section a heading opens. */
const sectionAfter = (tree: Root, index: number): readonly RootContent[] =>
  pipe(
    tree.children,
    Arr.drop(index + NEXT_NODE),
    Arr.takeWhile((node) => !isSectionEnd(node)),
  );

/**
 * Links to other skills found anywhere inside a node.
 * @internal
 */
export const skillUrlsIn = (node: RootContent): readonly string[] => {
  const urls: string[] = [];
  visit(node, "link", (link) => {
    urls.push(link.url);
  });
  return pipe(urls, Arr.filter(isSkillUrl));
};

/**
 * Section of a skill that lists the skills to read first, with its heading and the links in it.
 * @internal
 */
export interface PrerequisiteSection {
  readonly heading: Heading;
  readonly urls: readonly string[];
}

/**
 * Finds the section listing the skills to read first and the skill links it holds.
 * @internal
 */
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
