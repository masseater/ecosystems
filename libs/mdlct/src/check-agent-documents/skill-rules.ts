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

/** @hime5 mdlct.skill-rules.first-line First line of a document, where findings about the whole skill are reported. */
const ONE = 1;

/** @hime5 mdlct.skill-rules.ordered-max Default largest ordered list allowed in a skill before it counts as a procedure that belongs in a use case. */
const ORDERED_MAX = 5;

/** @hime5 mdlct.skill-rules.person First and second person pronouns in English and Japanese, which a skill description must avoid so it reads as third person. */
const PERSON = /\b(?:I|me|my|we|us|our)\b|\b(?:you|your)\b|私|僕|あなた|我々/u;

/** @hime5 mdlct.skill-rules.usecases Default heading of the section that must link every use case file. */
const USECASES: readonly string[] = ["Use cases"];

/** @hime5 mdlct.skill-rules.list-sections Default headings of sections that must open with a list or table. */
const LIST_SECTIONS: readonly string[] = ["Use cases", "References"];

/** @hime5 mdlct.skill-rules.list-types Block kinds allowed to open a list section. */
const LIST_TYPES: readonly string[] = ["list", "table"];

/** @hime5 mdlct.skill-rules.markdown Extension that marks a file under usecases as a use case document. */
const MARKDOWN = ".md";

const frontmatterOf = (context: RuleContext): Frontmatter =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.getOrElse((): Frontmatter => ({})),
  );

const fieldOf = (context: RuleContext, key: string): Option.Option<string> =>
  pipe(Option.fromNullishOr(frontmatterOf(context)[key]), Option.filter(Predicate.isString));

const skillDirectory = (context: RuleContext): string => directoryOf(context.filename);

/** @hime5 mdlct.skill-rules.skill-title Requires a skill document's level 1 title to equal the name in its frontmatter. */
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

/** @hime5 mdlct.skill-rules.skill-purpose-first Requires the first level 2 heading of a skill document to be one of the configured purpose headings, so every skill opens the same way. */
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

const linkedTargets = (context: RuleContext): readonly string[] =>
  pipe(
    linksOf(context),
    Arr.flatMap((node) => Option.toArray(localTargetOf(context)(node))),
  );

/** @hime5 mdlct.skill-rules.skill-usecases Requires a skill that has use case files to have a use case section linking every one of them. */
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

/** @hime5 mdlct.skill-rules.skill-list-first Requires a list section of a skill to start straight with its list or table, with no introductory sentence. */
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

/** @hime5 mdlct.skill-rules.skill-description-person Requires a skill description to be written in the third person, since agents read it to choose the skill. */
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

/** @hime5 mdlct.skill-rules.skill-no-when-section Forbids a when-to-use section, because an agent decides from the description before reading the body. */
export const skillNoWhenSection: Rule = bannedHeading({
  pattern: /when to use|when to load|使うとき|使用するとき|使いどころ|いつ使う|使用タイミング/iu,
  description: "SKILL.md has no when-to-use section",
  message: "the agent decides from the description before reading the body",
});

/** @hime5 mdlct.skill-rules.step-heading Matches headings numbered as procedure steps in English or Japanese. */
const isStepHeading = /^(?:step|ステップ|手順)\s*\d+|^\d+[.)．]/iu;

/** @hime5 mdlct.skill-rules.skill-no-steps Forbids numbered step headings and long ordered lists in a skill, moving procedures into use cases. */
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
