import {
  bannedHeading,
  defineRule,
  descendants,
  directoryOf,
  joinPath,
  linksOf,
  localTargetOf,
  matchesAny,
  numberOption,
  sectionLevel,
  sectionsOf,
  stringsOption,
  subHeadingsOf,
  titleOf,
} from "@r_masseater/y8/rules";
import type { Frontmatter, Rule, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

/**
 * First line of a document, where findings about the whole skill are reported.
 * @hime5 mdlct.skill-rules.first-line
 */
const ONE = 1;

/**
 * Default largest ordered list allowed in a skill before it counts as a procedure that belongs in a
 * use case.
 * @hime5 mdlct.skill-rules.ordered-max
 */
const ORDERED_MAX = 5;

/**
 * First and second person pronouns in English and Japanese, which a skill description must avoid so
 * it reads as third person.
 * @hime5 mdlct.skill-rules.person
 */
const PERSON = /\b(?:I|me|my|we|us|our)\b|\b(?:you|your)\b|私|僕|あなた|我々/u;

/**
 * Default heading of the section that must link every use case file.
 * @hime5 mdlct.skill-rules.usecases
 */
const USECASES: readonly string[] = ["Use cases"];

/**
 * Default headings of sections that must open with a list or table.
 * @hime5 mdlct.skill-rules.list-sections
 */
const LIST_SECTIONS: readonly string[] = ["Use cases", "References"];

/**
 * Block kinds allowed to open a list section.
 * @hime5 mdlct.skill-rules.list-types
 */
const LIST_TYPES: readonly string[] = ["list", "table"];

/**
 * Extension that marks a file under usecases as a use case document.
 * @hime5 mdlct.skill-rules.markdown
 */
const MARKDOWN = ".md";

/** Frontmatter of the document being checked, empty when it has none. */
const frontmatterOf = (context: RuleContext): Frontmatter =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.getOrElse((): Frontmatter => ({})),
  );

/** Reads one text field of the document's frontmatter, if set. */
const fieldOf = (context: RuleContext, key: string): Option.Option<string> =>
  pipe(Option.fromNullishOr(frontmatterOf(context)[key]), Option.filter(Predicate.isString));

/** Folder holding the skill, under which its usecases folder is looked for. */
const skillDirectory = (context: RuleContext): string => directoryOf(context.filename);

/**
 * Requires a skill document's level 1 title to equal the name in its frontmatter.
 * @hime5 mdlct.skill-rules.skill-title
 */
export const skillTitle: Rule = defineRule({
  meta: { description: "The level 1 title of SKILL.md is its name" },
  create: (context) => ({
    document: (): void => {
      const title = titleOf(context);
      const name = fieldOf(context, "name");
      const matches = pipe(
        Option.all({ title, name }),
        Option.exists(({ title: heading, name: value }) => heading.text === value),
      );
      if (Option.isSome(name) && !matches) {
        context.report({ line: ONE, message: `Start with the title ${name.value}` });
      }
    },
  }),
});

/**
 * Requires the first level 2 heading of a skill document to be one of the configured purpose
 * headings, so every skill opens the same way.
 * @hime5 mdlct.skill-rules.skill-purpose-first
 */
export const skillPurposeFirst: Rule = defineRule({
  meta: { description: "The first level 2 heading of SKILL.md is the fixed purpose heading" },
  create: (context) => ({
    document: (): void => {
      const names = stringsOption({ key: "headings", fallback: [] })(context);
      const first = pipe(
        subHeadingsOf(context),
        Arr.findFirst(({ level }) => level === sectionLevel),
      );
      const ok = pipe(
        first,
        Option.exists(({ text }) => matchesAny(names)(text)),
      );
      if (Arr.isReadonlyArrayNonEmpty(names) && !ok) {
        context.report({
          line: ONE,
          message: `Make the first level 2 heading ${Arr.join(names, " or ")}`,
        });
      }
    },
  }),
});

/** Local files the document links to, used to see which use cases are reachable. */
const linkedTargets = (context: RuleContext): readonly string[] =>
  pipe(
    linksOf(context),
    Arr.flatMap((node) => Option.toArray(localTargetOf(context)(node))),
  );

/**
 * Requires a skill that has use case files to have a use case section linking every one of them.
 * @hime5 mdlct.skill-rules.skill-usecases
 */
export const skillUsecases: Rule = defineRule({
  meta: { description: "A skill with a usecases directory links every use case" },
  create: (context) => ({
    document: (): void => {
      const directory = joinPath(skillDirectory(context), "usecases");
      const usecases = pipe(context.filesUnder(directory), Arr.filter(Str.endsWith(MARKDOWN)));
      const names = stringsOption({ key: "headings", fallback: USECASES })(context);
      const hasSection = pipe(
        subHeadingsOf(context),
        Arr.some(({ text }) => matchesAny(names)(text)),
      );
      if (Arr.isReadonlyArrayNonEmpty(usecases) && !hasSection) {
        context.report({ line: ONE, message: `Add a ${Arr.join(names, " or ")} section` });
      }
      const linked = linkedTargets(context);
      for (const path of pipe(
        usecases,
        Arr.filter((usecase) => !Arr.contains(linked, usecase)),
      )) {
        context.report({ line: ONE, message: `Link the use case ${path}` });
      }
    },
  }),
});

/**
 * Requires a list section of a skill to start straight with its list or table, with no introductory
 * sentence.
 * @hime5 mdlct.skill-rules.skill-list-first
 */
export const skillListFirst: Rule = defineRule({
  meta: {
    description:
      "A list section of SKILL.md starts with its list or table, with no sentence before it",
  },
  create: (context) => ({
    document: (): void => {
      const names = stringsOption({ key: "lists", fallback: LIST_SECTIONS })(context);
      const offending = pipe(
        sectionsOf(context),
        Arr.filter(
          ({ heading }) => heading.level === sectionLevel && matchesAny(names)(heading.text),
        ),
        Arr.filter(({ blocks }) =>
          pipe(
            Arr.head(blocks),
            Option.exists((first) => !Arr.contains(LIST_TYPES, first.type)),
          ),
        ),
      );
      for (const section of offending) {
        context.report({
          node: section.heading.node,
          message: `${section.heading.text}: put the list or table right under the heading; write when to read each item in its row`,
        });
      }
    },
  }),
});

/**
 * Requires a skill description to be written in the third person, since agents read it to choose
 * the skill.
 * @hime5 mdlct.skill-rules.skill-description-person
 */
export const skillDescriptionPerson: Rule = defineRule({
  meta: { description: "The description is written in the third person" },
  create: (context) => ({
    document: (): void => {
      const personal = pipe(
        fieldOf(context, "description"),
        Option.exists((description) => PERSON.test(description)),
      );
      if (personal) {
        context.report({ line: ONE, message: "Write the description in the third person" });
      }
    },
  }),
});

/**
 * Forbids a when-to-use section, because an agent decides from the description before reading the
 * body.
 * @hime5 mdlct.skill-rules.skill-no-when-section
 */
export const skillNoWhenSection: Rule = bannedHeading({
  pattern: /when to use|when to load|使うとき|使用するとき|使いどころ|いつ使う|使用タイミング/iu,
  description: "SKILL.md has no when-to-use section",
  message: "the agent decides from the description before reading the body",
});

/**
 * Matches headings numbered as procedure steps in English or Japanese.
 * @hime5 mdlct.skill-rules.step-heading
 */
const isStepHeading = /^(?:step|ステップ|手順)\s*\d+|^\d+[.)．]/iu;

/**
 * Forbids numbered step headings and long ordered lists in a skill, moving procedures into use
 * cases.
 * @hime5 mdlct.skill-rules.skill-no-steps
 */
export const skillNoSteps: Rule = defineRule({
  meta: { description: "SKILL.md has no numbered steps; procedures go to usecases" },
  create: (context) => ({
    document: (): void => {
      const max = numberOption({ key: "max", fallback: ORDERED_MAX })(context);
      for (const heading of pipe(
        subHeadingsOf(context),
        Arr.filter(({ text }) => isStepHeading.test(text)),
      )) {
        context.report({ node: heading.node, message: "Move numbered steps to a use case" });
      }
      const lists = pipe(
        descendants(context.root),
        Arr.filter((node) => node.type === "list" && node.data["ordered"] === true),
        Arr.filter((node) => node.children.length > max),
      );
      for (const node of lists) {
        context.report({
          node,
          message: `Ordered list of more than ${String(max)} steps; move it to a use case`,
        });
      }
    },
  }),
});
