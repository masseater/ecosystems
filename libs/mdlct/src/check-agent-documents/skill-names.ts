import {
  defineRule,
  descendants,
  destinationOf,
  proseNodes,
  skillNamesIn,
  stringOption,
  stringsOption,
} from "@r_masseater/y8/rules";
import type { MarkdownNode, Report, Rule, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 mdlct.skill-names.hyphen Character whose presence makes a skill name distinctive enough to match without the word skill after it. */
const HYPHEN = "-";

/** @hime5 mdlct.skill-names.regex-special Matches regular expression metacharacters so a skill name can be escaped into a pattern. */
const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

/** @hime5 mdlct.skill-names.backticks Matches backticks, stripped from inline code before comparing it with skill names. */
const BACKTICKS = /`/gu;

/** @hime5 mdlct.skill-names.skill-link Prefix of a link destination that already points at a skill, so a name inside it is allowed. */
const SKILL_LINK = "skill:";

/** @hime5 mdlct.skill-names.pattern-cache Cache of compiled mention patterns per skill name. */
const patterns = new Map<string, RegExp>();

const compile = (name: string): RegExp => {
  const escaped = Str.replaceAll(SPECIAL, String.raw`\$&`)(name);
  return pipe(
    Option.liftPredicate(name, Str.includes(HYPHEN)),
    Option.match({
      onNone: () => new RegExp(`(?<![\\w-])${escaped}\\s*(?:スキル|skill)`, "iu"),
      onSome: () => new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, "u"),
    }),
  );
};

const patternOf = (name: string): RegExp => patterns.getOrInsertComputed(name, () => compile(name));

/** @hime5 mdlct.skill-names.skill-directory Matches the skills directory a file sits in, to learn the skill's own name. */
const SKILL_DIRECTORY = /(?:^|\/)skills\/(?<skill>[^/]+)\//u;

const directorySkill = (context: RuleContext): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(SKILL_DIRECTORY.exec(context.filename)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "skill")),
  );

const ownName = (context: RuleContext): readonly string[] =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.flatMap((frontmatter) => Option.fromNullishOr(frontmatter["name"])),
    Option.filter(Predicate.isString),
    Option.orElse(() => directorySkill(context)),
    Option.toArray,
  );

const namesIn = (context: RuleContext): readonly string[] => {
  const allowed = [...stringsOption({ key: "allow", fallback: [] })(context), ...ownName(context)];
  return pipe(
    [...stringsOption({ key: "names", fallback: [] })(context), ...skillNamesIn(context)],
    Arr.dedupe,
    Arr.filter((name) => !Arr.contains(allowed, name)),
  );
};

const isIndex = (context: RuleContext): boolean =>
  pipe(
    Option.all({
      index: stringOption("index")(context),
      frontmatter: Option.fromNullishOr(context.frontmatter),
    }),
    Option.exists(({ index, frontmatter }) => frontmatter["name"] === index),
  );

const messageOf = (name: string): string =>
  `Names the skill ${name} in prose; link it as <skill:package#${name}> instead`;

const textMentions =
  (context: RuleContext, names: readonly string[]) =>
  (node: MarkdownNode): readonly Report[] =>
    pipe(
      names,
      Arr.filter((name) => patternOf(name).test(context.textOf(node))),
      Arr.map((name): Report => ({ node, message: messageOf(name) })),
    );

const codeMentions =
  (context: RuleContext, names: readonly string[]) =>
  (node: MarkdownNode): readonly Report[] => {
    const text = Str.replaceAll(BACKTICKS, "")(context.textOf(node));
    return pipe(
      Option.liftPredicate(text, (value) => Arr.contains(names, value)),
      Option.map((name): Report => ({ node, message: messageOf(name) })),
      Option.toArray,
    );
  };

const isInSkillLink = (node: MarkdownNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists(
      (parent) =>
        pipe(destinationOf(parent), Option.exists(Str.startsWith(SKILL_LINK))) ||
        isInSkillLink(parent),
    ),
  );

const reportsOf = (context: RuleContext): readonly Report[] => {
  const names = namesIn(context);
  const nodes = descendants(context.root);
  return [
    ...pipe(
      proseNodes(context),
      Arr.filter((node) => !isInSkillLink(node)),
      Arr.flatMap(textMentions(context, names)),
    ),
    ...pipe(
      nodes,
      Arr.filter((node) => node.type === "code"),
      Arr.flatMap(codeMentions(context, names)),
    ),
  ];
};

/** @hime5 mdlct.skill-names.no-skill-names Rule that only the index skill may mention other skills, and others must link them. */
export const noSkillNames: Rule = defineRule({
  meta: { description: "Only the index skill names other skills" },
  create: (context) => ({
    document: (): void => {
      if (isIndex(context)) {
        return;
      }
      for (const report of reportsOf(context)) {
        context.report(report);
      }
    },
  }),
});
