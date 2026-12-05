import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Heading } from "mdast";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";

import { PREREQUISITES, isTitled, lineOf, prerequisitesOf } from "#/entities/skill/index.ts";
import type { SkillDocument, SkillFile } from "#/entities/skill/index.ts";

import type { Finding } from "./finding.ts";

const NONE: readonly Finding[] = [];

interface Section {
  readonly title: string;
  readonly words: readonly string[];
}

const SECTIONS: readonly Section[] = [
  { title: PREREQUISITES, words: [PREREQUISITES, "prerequisite"] },
  { title: "出典", words: ["出典"] },
];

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

const checkPrerequisites = (skill: SkillFile, document: SkillDocument): readonly Finding[] =>
  pipe(
    prerequisitesOf(document),
    Option.filter((section) => Arr.isReadonlyArrayEmpty(section.urls)),
    Option.match({
      onNone: () => NONE,
      onSome: ({ heading }) => [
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
