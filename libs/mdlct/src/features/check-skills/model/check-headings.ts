import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Heading, RootContent } from "mdast";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";

import { isSkillUrl } from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

import type { Finding, SkillFile } from "./finding.ts";

const SECTION_DEPTH = 2;
const FIRST_LINE = 1;

interface Section {
  readonly title: string;
  readonly words: readonly string[];
}

const SECTIONS: readonly Section[] = [
  { title: "前提", words: ["前提", "prerequisite"] },
  { title: "出典", words: ["出典"] },
];

const lineOf = (document: SkillDocument, node: RootContent): number =>
  (node.position?.start.line ?? FIRST_LINE) + document.bodyOffset;

const isExact = (heading: Heading, section: Section): boolean =>
  heading.depth === SECTION_DEPTH && Str.trim(toString(heading)) === section.title;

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
      Arr.findFirst((section) => resembles(heading, section) && !isExact(heading, section)),
      Option.match({
        onNone: () => [],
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

const hasSkillLink = (node: RootContent): boolean => {
  let found = false;
  visit(node, "link", (link) => {
    found = found || isSkillUrl(link.url);
  });
  return found;
};

const checkPrerequisites = (skill: SkillFile, document: SkillDocument): readonly Finding[] => {
  const children = document.tree.children;
  const start = pipe(
    children,
    Arr.findFirstIndex(
      (node) => node.type === "heading" && isExact(node, { title: "前提", words: [] }),
    ),
  );
  return Option.match(start, {
    onNone: () => [],
    onSome: (index) => {
      const rest = pipe(children, Arr.drop(index + 1));
      const section = pipe(
        rest,
        Arr.takeWhile((node) => !(node.type === "heading" && node.depth <= SECTION_DEPTH)),
      );
      return Arr.some(section, hasSkillLink)
        ? []
        : [
            {
              rule: "empty-prerequisites",
              file: skill.file,
              line: lineOf(document, children[index] ?? document.tree.children[0]!),
              message: "## 前提 must list at least one <skill:package#skill>.",
            },
          ];
    },
  });
};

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
