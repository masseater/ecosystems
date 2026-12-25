import { defineRule, matchesAny, sectionLevel, sectionsOf, subHeadingsOf } from "@r_masseater/y8";
import { Array as Arr, Option, Record as Rec, String as Str, Struct, pipe } from "effect";

import type { Heading, Rule, RuleContext } from "#/check-agent-documents/y8-types.ts";

import { fieldOf } from "./skill-fields.ts";

/** @hime5 mdlct.skill-sections.names */
type Names = Readonly<Record<"english" | "japanese", string>>;

/** @hime5 mdlct.skill-sections.usecases */
const USECASES: Names = { english: "Use cases", japanese: "ユースケース" };

/** @hime5 mdlct.skill-sections.list-sections */
const LIST_SECTIONS: readonly Names[] = [
  USECASES,
  { english: "References", japanese: "リファレンス" },
];

/** @hime5 mdlct.skill-sections.list-types */
const LIST_TYPES: readonly string[] = ["list", "table"];

/** @hime5 mdlct.skill-sections.japanese-letter */
const JAPANESE_LETTER = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu;

/** @hime5 mdlct.skill-sections.latin-word */
const LATIN_WORD = /\p{Script=Latin}+/gu;

const countOf =
  (pattern: RegExp) =>
  (text: string): number =>
    pipe(text, Str.matchAll(pattern), Arr.fromIterable).length;

const isJapanese = (text: string): boolean =>
  countOf(JAPANESE_LETTER)(text) > countOf(LATIN_WORD)(text);

const languageOf = (context: RuleContext): keyof Names => {
  if (Option.exists(fieldOf(context, "description"), isJapanese)) {
    return "japanese";
  }
  return "english";
};

const isNamed =
  (names: Names) =>
  ({ text }: Heading): boolean =>
    matchesAny(Rec.values(names))(text);

/** @internal */
export const isUsecasesHeading = isNamed(USECASES);

const headingIn =
  (context: RuleContext) =>
  (names: Names): string =>
    `## ${names[languageOf(context)]}`;

/** @internal */
export const usecasesHeading = (context: RuleContext): string => headingIn(context)(USECASES);

const namesOf = (heading: Heading): Option.Option<Names> =>
  pipe(
    LIST_SECTIONS,
    Arr.findFirst((names) => isNamed(names)(heading)),
  );

/** @hime5 mdlct.skill-sections.skill-section-names */
export const skillSectionNames: Rule = defineRule({
  meta: {
    description:
      "The use case and reference sections of SKILL.md are named in the language of its description",
  },
  create: (context) => ({
    document: (): void => {
      const language = languageOf(context);
      const foreign = pipe(
        subHeadingsOf(context),
        Arr.flatMap((heading) =>
          pipe(
            namesOf(heading),
            Option.filter((names) => !matchesAny([names[language]])(heading.text)),
            Option.map((names) => ({ heading, names })),
            Option.toArray,
          ),
        ),
      );
      for (const { heading, names } of foreign) {
        context.report({
          node: heading.node,
          message: `Name this section "${names[language]}", in the language of the description`,
        });
      }
    },
  }),
});

/** @hime5 mdlct.skill-sections.skill-list-first */
export const skillListFirst: Rule = defineRule({
  meta: {
    description:
      "A list section of SKILL.md starts with its list or table, with no sentence before it",
  },
  create: (context) => ({
    document: (): void => {
      const offending = pipe(
        sectionsOf(context),
        Arr.filter(
          ({ heading }) => heading.level === sectionLevel() && Option.isSome(namesOf(heading)),
        ),
        Arr.filter(({ blocks }) =>
          pipe(
            Arr.head(blocks),
            Option.exists((first) => !Arr.contains(LIST_TYPES, first.type)),
          ),
        ),
        Arr.map(Struct.get("heading")),
      );
      for (const { node, text } of offending) {
        context.report({
          node,
          message: `${text}: put the list or table right under the heading; write when to read each item in its row`,
        });
      }
    },
  }),
});
