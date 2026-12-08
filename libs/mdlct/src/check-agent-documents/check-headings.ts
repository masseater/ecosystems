import {
  descendants,
  destinationOf,
  headingsOf,
  sectionLevel,
  sectionsOf,
} from "@r_masseater/y8/rules";
import type { Heading, RuleContext, Section } from "@r_masseater/y8/rules";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { PREREQUISITES, isSkillUrl } from "#/skill/index.ts";

import type { Finding } from "./finding.ts";

/** @hime5 mdlct.check-headings.none Empty result of a heading check that found nothing. */
const NONE: readonly Finding[] = [];

/** @hime5 mdlct.check-headings.title-level Heading depth of the document title, which the fixed section checks skip. */
const TITLE_LEVEL = 1;

interface FixedSection {
  readonly title: string;
  readonly words: readonly string[];
}

/** @hime5 mdlct.check-headings.sections Sections a skill document must spell exactly, prerequisites and sources. */
const SECTIONS: readonly FixedSection[] = [
  { title: PREREQUISITES, words: [PREREQUISITES, "prerequisite"] },
  { title: "出典", words: ["出典"] },
];

const isTitled = (heading: Heading, title: string): boolean =>
  heading.level === sectionLevel && Str.trim(heading.text) === title;

const resembles = (heading: Heading, section: FixedSection): boolean => {
  const text = Str.toLowerCase(heading.text);
  return pipe(
    section.words,
    Arr.some((word) => Str.includes(word)(text)),
  );
};

const checkHeading = (heading: Heading): readonly Finding[] =>
  pipe(
    SECTIONS,
    Arr.findFirst(
      (section) =>
        heading.level > TITLE_LEVEL &&
        resembles(heading, section) &&
        !isTitled(heading, section.title),
    ),
    Option.match({
      onNone: () => NONE,
      onSome: (section) => [
        {
          rule: "heading-form",
          node: heading.node,
          message: `Write this heading exactly as "## ${section.title}".`,
        },
      ],
    }),
  );

const listsSkill = (section: Section): boolean =>
  pipe(
    section.blocks,
    Arr.flatMap(descendants),
    Arr.filter((node) => node.type === "link"),
    Arr.some((node) => pipe(destinationOf(node), Option.exists(isSkillUrl))),
  );

const checkPrerequisites = (context: RuleContext): readonly Finding[] =>
  pipe(
    sectionsOf(context),
    Arr.findFirst((section) => isTitled(section.heading, PREREQUISITES)),
    Option.filter((section) => !listsSkill(section)),
    Option.match({
      onNone: () => NONE,
      onSome: ({ heading }) => [
        {
          rule: "empty-prerequisites",
          node: heading.node,
          message: "## 前提 must list at least one <skill:package#skill>.",
        },
      ],
    }),
  );

/** @internal */
export const checkHeadings = (context: RuleContext): readonly Finding[] => [
  ...pipe(headingsOf(context), Arr.flatMap(checkHeading)),
  ...checkPrerequisites(context),
];
