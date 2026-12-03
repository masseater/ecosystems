import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Heading, Root, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";

import { isSkillUrl, lineOf } from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

import type { Finding, SkillFile } from "./finding.ts";

const SECTION_DEPTH = 2;
const PREREQUISITES = "前提";
const NEXT_NODE = 1;
const NO_LINKS = 0;
const NONE: readonly Finding[] = [];

interface Section {
  readonly title: string;
  readonly words: readonly string[];
}

const SECTIONS: readonly Section[] = [
  { title: PREREQUISITES, words: [PREREQUISITES, "prerequisite"] },
  { title: "出典", words: ["出典"] },
];

const isTitled = (heading: Heading, title: string): boolean =>
  heading.depth === SECTION_DEPTH && Str.trim(toString(heading)) === title;

const resembles = (heading: Heading, section: Section): boolean => {
  const text = Str.toLowerCase(toString(heading));
  return pipe(
    section.words,
    Arr.some((word) => Str.includes(word)(text)),
  );
};

const checkHeading =
  (skill: SkillFile, document: SkillDocument) =>
  (heading: Heading): readonly Finding[] =>
    pipe(
      SECTIONS,
      Arr.findFirst((section) => resembles(heading, section) && !isTitled(heading, section.title)),
      Option.match({
        onNone: () => NONE,
        onSome: (section) => [
          {
            rule: "heading-form",
            file: skill.file,
            line: lineOf(document, heading),
            message: `Write this heading exactly as "## ${section.title}".`,
          },
        ],
      }),
    );

const skillLinksIn = (node: RootContent): number => {
  const urls: string[] = [];
  visit(node, "link", (link) => {
    urls.push(link.url);
  });
  return pipe(urls, Arr.filter(isSkillUrl), Arr.length);
};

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

const checkPrerequisites = (skill: SkillFile, document: SkillDocument): readonly Finding[] =>
  pipe(
    document.tree.children,
    Arr.findFirstIndex(isPrerequisites),
    Option.filter((index) =>
      pipe(
        sectionAfter(document.tree, index),
        Arr.every((node) => skillLinksIn(node) === NO_LINKS),
      ),
    ),
    Option.flatMap((index) => pipe(document.tree.children, Arr.get(index))),
    Option.match({
      onNone: () => NONE,
      onSome: (heading) => [
        {
          rule: "empty-prerequisites",
          file: skill.file,
          line: lineOf(document, heading),
          message: "## 前提 must list at least one <skill:package#skill>.",
        },
      ],
    }),
  );

/** @internal */
export const checkHeadings = (skill: SkillFile, document: SkillDocument): readonly Finding[] => {
  const headings: Heading[] = [];
  visit(document.tree, "heading", (heading) => {
    headings.push(heading);
  });
  return [
    ...pipe(headings, Arr.flatMap(checkHeading(skill, document))),
    ...checkPrerequisites(skill, document),
  ];
};
