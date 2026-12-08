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

/**
 * Empty result of a heading check that found nothing.
 * @hime5 mdlct.check-headings.none
 */
const NONE: readonly Finding[] = [];

/**
 * Heading depth of the document title, which the fixed section checks skip.
 * @hime5 mdlct.check-headings.title-level
 */
const TITLE_LEVEL = 1;

/** Section whose heading must be written exactly, with words that suggest a heading meant it. */
interface FixedSection {
  readonly title: string;
  readonly words: readonly string[];
}

/**
 * Sections a skill document must spell exactly, prerequisites and sources.
 * @hime5 mdlct.check-headings.sections
 */
const SECTIONS: readonly FixedSection[] = [
  { title: PREREQUISITES, words: [PREREQUISITES, "prerequisite"] },
  { title: "出典", words: ["出典"] },
];

/** Tells whether a heading is the exact section heading at section depth. */
const isTitled = (heading: Heading, title: string): boolean =>
  heading.level === sectionLevel && Str.trim(heading.text) === title;

/** Tells whether a heading's text contains a word suggesting it means a fixed section. */
const resembles = (heading: Heading, section: FixedSection): boolean => {
  const text = Str.toLowerCase(heading.text);
  return pipe(
    section.words,
    Arr.some((word) => Str.includes(word)(text)),
  );
};

/** Reports a heading that looks like a fixed section but is not written exactly as it. */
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

/** Tells whether a section links at least one skill reference. */
const listsSkill = (section: Section): boolean =>
  pipe(
    section.blocks,
    Arr.flatMap(descendants),
    Arr.filter((node) => node.type === "link"),
    Arr.some((node) => pipe(destinationOf(node), Option.exists(isSkillUrl))),
  );

/** Reports a prerequisites section that links no skill. */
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

/**
 * Findings about the fixed headings of a skill document and the content of its prerequisites.
 * @internal
 */
export const checkHeadings = (context: RuleContext): readonly Finding[] => [
  ...pipe(headingsOf(context), Arr.flatMap(checkHeading)),
  ...checkPrerequisites(context),
];
