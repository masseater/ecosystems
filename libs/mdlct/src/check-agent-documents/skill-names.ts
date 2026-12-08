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

/**
 * Character whose presence makes a skill name distinctive enough to match without the word skill
 * after it.
 * @hime5 mdlct.skill-names.hyphen
 */
const HYPHEN = "-";

/**
 * Matches regular expression metacharacters so a skill name can be escaped into a pattern.
 * @hime5 mdlct.skill-names.regex-special
 */
const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

/**
 * Matches backticks, stripped from inline code before comparing it with skill names.
 * @hime5 mdlct.skill-names.backticks
 */
const BACKTICKS = /`/gu;

/**
 * Prefix of a link destination that already points at a skill, so a name inside it is allowed.
 * @hime5 mdlct.skill-names.skill-link
 */
const SKILL_LINK = "skill:";

/**
 * Cache of compiled mention patterns per skill name.
 * @hime5 mdlct.skill-names.pattern-cache
 */
const patterns = new Map<string, RegExp>();

/** Builds the pattern that finds a skill name mentioned in prose. */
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

/** Gives the cached mention pattern of a skill name, compiling it on first use. */
const patternOf = (name: string): RegExp => patterns.getOrInsertComputed(name, () => compile(name));

/**
 * Matches the skills directory a file sits in, to learn the skill's own name.
 * @hime5 mdlct.skill-names.skill-directory
 */
const SKILL_DIRECTORY = /(?:^|\/)skills\/(?<skill>[^/]+)\//u;

/** Reads the skill a file belongs to from its directory path. */
const directorySkill = (context: RuleContext): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(SKILL_DIRECTORY.exec(context.filename)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "skill")),
  );

/** Finds the name of the skill a document belongs to, so it may name itself. */
const ownName = (context: RuleContext): readonly string[] =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.flatMap((frontmatter) => Option.fromNullishOr(frontmatter["name"])),
    Option.filter(Predicate.isString),
    Option.orElse(() => directorySkill(context)),
    Option.toArray,
  );

/** Lists the skill names a document must not mention, leaving out allowed ones and its own. */
const namesIn = (context: RuleContext): readonly string[] => {
  const allowed = [...stringsOption({ key: "allow", fallback: [] })(context), ...ownName(context)];
  return pipe(
    [...stringsOption({ key: "names", fallback: [] })(context), ...skillNamesIn(context)],
    Arr.dedupe,
    Arr.filter((name) => !Arr.contains(allowed, name)),
  );
};

/** Tells whether a document is the index skill, the one allowed to route to others. */
const isIndex = (context: RuleContext): boolean =>
  pipe(
    Option.all({
      index: stringOption("index")(context),
      frontmatter: Option.fromNullishOr(context.frontmatter),
    }),
    Option.exists(({ index, frontmatter }) => frontmatter["name"] === index),
  );

/** Message telling the writer to link a mentioned skill instead of naming it. */
const messageOf = (name: string): string =>
  `Names the skill ${name} in prose; link it as <skill:package#${name}> instead`;

/** Reports skill names that appear in a prose node. */
const textMentions =
  (context: RuleContext, names: readonly string[]) =>
  (node: MarkdownNode): readonly Report[] =>
    pipe(
      names,
      Arr.filter((name) => patternOf(name).test(context.textOf(node))),
      Arr.map((name): Report => ({ node, message: messageOf(name) })),
    );

/** Reports inline code that is exactly a skill name. */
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

/** Tells whether a node sits inside a skill: link, where naming the skill is expected. */
const isInSkillLink = (node: MarkdownNode): boolean =>
  pipe(
    Option.fromNullishOr(node.parent),
    Option.exists(
      (parent) =>
        pipe(destinationOf(parent), Option.exists(Str.startsWith(SKILL_LINK))) ||
        isInSkillLink(parent),
    ),
  );

/** Finds every unlinked mention of another skill in a document. */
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

/**
 * Rule that only the index skill may mention other skills, and others must link them.
 * @hime5 mdlct.skill-names.no-skill-names
 */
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
