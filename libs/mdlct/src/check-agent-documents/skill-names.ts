import { baseName } from "@r_masseater/quinvaro";
import {
  tag,
  defineRule,
  descendants,
  destinationOf,
  proseNodes,
  skillNamesIn,
  stringOption,
  stringsOption,
} from "@r_masseater/y8";
import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

import type { MarkdownNode, Report, Rule, RuleContext } from "#/check-agent-documents/y8-types.ts";

import { skillPlaceOf } from "./skill-place.ts";

/** @hime5 mdlct.skill-names.hyphen */
const HYPHEN = "-";

/** @hime5 mdlct.skill-names.backticks */
const BACKTICKS = "`";

/** @hime5 mdlct.skill-names.skill-link */
const SKILL_LINK = "skill:";

/** @hime5 mdlct.skill-names.pattern-cache */
const patterns = new Map<string, RegExp>();

const compile = (name: string): RegExp => {
  const escaped = RegExp.escape(name);
  return pipe(
    Option.liftPredicate(name, Str.includes(HYPHEN)),
    Option.match({
      onNone: () => new RegExp(`(?<![\\w-])${escaped}\\s*(?:スキル|skill)`, "iu"),
      onSome: () => new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, "u"),
    }),
  );
};

const patternOf = (name: string): RegExp => patterns.getOrInsertComputed(name, () => compile(name));

const declaredName = (context: RuleContext): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.flatMap((frontmatter) => Option.fromNullishOr(frontmatter["name"])),
    Option.filter(Predicate.isString),
  );

const ownName = (context: RuleContext): Option.Option<string> =>
  pipe(
    declaredName(context),
    Option.orElse(() => Option.map(skillPlaceOf(context), ({ root }) => baseName(root))),
  );

const writtenNames = (context: RuleContext): readonly string[] => {
  const text = Str.toLowerCase(context.text);
  return pipe(
    [...stringsOption({ key: "names", fallback: [] })(context), ...skillNamesIn(context)],
    Arr.filter((name) => Str.includes(Str.toLowerCase(name))(text)),
    Arr.dedupe,
  );
};

const isIndex = (context: RuleContext): boolean =>
  pipe(
    stringOption("index")(context),
    Option.exists((index) => Option.contains(declaredName(context), index)),
  );

const bannedNames = (context: RuleContext): readonly string[] => {
  const written = writtenNames(context);
  if (Arr.isReadonlyArrayEmpty(written) || isIndex(context)) {
    return [];
  }
  const allowed = [
    ...stringsOption({ key: "allow", fallback: [] })(context),
    ...Option.toArray(ownName(context)),
  ];
  return pipe(
    written,
    Arr.filter((name) => !Arr.contains(allowed, name)),
  );
};

const messageOf = (name: string): string =>
  `Names the skill ${name} in prose; link it as <skill:package#${name}> instead`;

const textMentions =
  (context: RuleContext, names: readonly string[]) =>
  (node: MarkdownNode): readonly Report[] => {
    const text = context.textOf(node);
    return pipe(
      names,
      Arr.filter((name) => patternOf(name).test(text)),
      Arr.map((name): Report => ({ node, message: messageOf(name) })),
    );
  };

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
  const names = bannedNames(context);
  if (Arr.isReadonlyArrayEmpty(names)) {
    return [];
  }
  return [
    ...pipe(
      proseNodes(context),
      Arr.filter((node) => !isInSkillLink(node)),
      Arr.flatMap(textMentions(context, names)),
    ),
    ...pipe(
      descendants(context.root),
      Arr.filter((node) => node.type === tag().code),
      Arr.flatMap(codeMentions(context, names)),
    ),
  ];
};

/** @hime5 mdlct.skill-names.no-skill-names */
export const noSkillNames: Rule = defineRule({
  meta: { description: "Only the index skill names other skills", readsOtherFiles: true },
  create: (context) => ({
    document: (): void => {
      for (const report of reportsOf(context)) {
        context.report(report);
      }
    },
  }),
});
