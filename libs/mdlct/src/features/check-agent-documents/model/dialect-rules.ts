import { SKILL_FILE, defineRule, directoryOf } from "@r_masseater/y8/rules";
import type { Rule, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import { keyOf, readSkillDocument } from "#/entities/skill/index.ts";
import type { SkillFile, SkillIndex, SkillReference } from "#/entities/skill/index.ts";

import { checkFrontmatter } from "./check-frontmatter.ts";
import { checkHeadings } from "./check-headings.ts";
import { checkLinks } from "./check-links.ts";
import type { Finding, RuleId } from "./finding.ts";

const SEPARATOR = "/";
const ROOT = "";
const NODE_MODULES = "node_modules";
const SKILLS = "skills";
const SKILL_MD = "SKILL.md";

const nameOf = (context: RuleContext, file: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(context.manifestOf(file)),
    Option.flatMap((manifest) => Option.fromNullishOr(manifest.data["name"])),
    Option.filter(Predicate.isString),
  );

const localKeysOf = (context: RuleContext): ReadonlySet<string> =>
  new Set(
    pipe(
      context.filesUnder(ROOT),
      Arr.flatMap((file) =>
        pipe(
          Option.fromNullishOr(SKILL_FILE.exec(file)),
          Option.flatMapNullishOr((found) => found.groups),
          Option.flatMap((groups) => Rec.get(groups, "name")),
          Option.flatMap((skill) =>
            Option.map(nameOf(context, file), (owner) => `${owner}#${skill}`),
          ),
          Option.toArray,
        ),
      ),
    ),
  );

const installedPath = (reference: SkillReference): string =>
  Arr.join([NODE_MODULES, reference.package, SKILLS, reference.skill, SKILL_MD], SEPARATOR);

const installed = (context: RuleContext, reference: SkillReference): boolean => {
  const text = context.readText(installedPath(reference));
  return Option.isSome(Option.fromUndefinedOr(text));
};

const indexes = new WeakMap<RuleContext["filesUnder"], ReadonlySet<string>>();

const indexOf = (context: RuleContext): SkillIndex => {
  const local = indexes.getOrInsertComputed(context.filesUnder, () => localKeysOf(context));
  return {
    hasSkill: (reference) => local.has(keyOf(reference)) || installed(context, reference),
  };
};

const skillOf = (context: RuleContext): Option.Option<SkillFile> =>
  Option.map(nameOf(context, context.filename), (owner) => ({
    file: context.filename,
    directory: pipe(
      Str.split(SEPARATOR)(directoryOf(context.filename)),
      Arr.last,
      Option.getOrElse(() => ROOT),
    ),
    package: owner,
    text: context.text,
  }));

const findingsOf = (context: RuleContext): readonly Finding[] =>
  pipe(
    skillOf(context),
    Option.map((skill) => {
      const document = readSkillDocument(skill.text);
      return [
        ...checkFrontmatter(skill, document),
        ...checkHeadings(skill, document),
        ...checkLinks(skill, document, indexOf(context)),
      ];
    }),
    Option.getOrElse((): readonly Finding[] => []),
  );

const found = new WeakMap<object, readonly Finding[]>();

const dialectRule = (id: RuleId, description: string): Rule =>
  defineRule({
    meta: { description },
    create: (context) => ({
      document: (): void => {
        const findings = found.getOrInsertComputed(context.root, () => findingsOf(context));
        for (const finding of pipe(
          findings,
          Arr.filter((each) => each.rule === id),
        )) {
          context.report({ line: finding.line, message: finding.message });
        }
      },
    }),
  });

export const DIALECT_RULES: Readonly<Record<RuleId, Rule>> = {
  frontmatter: dialectRule(
    "frontmatter",
    "The frontmatter of SKILL.md holds only name, description and the Claude Code fields",
  ),
  "name-matches-directory": dialectRule(
    "name-matches-directory",
    "The name of a skill equals its directory name",
  ),
  "reference-form": dialectRule(
    "reference-form",
    "A skill points to another skill only as <skill:package#skill>",
  ),
  "reference-target": dialectRule(
    "reference-target",
    "A <skill:package#skill> names a skill of the repository or of an installed package",
  ),
  "heading-form": dialectRule(
    "heading-form",
    "The prerequisites and sources sections use their fixed headings",
  ),
  "empty-prerequisites": dialectRule(
    "empty-prerequisites",
    "The prerequisites section lists at least one skill",
  ),
  "absolute-path": dialectRule("absolute-path", "A link in SKILL.md is relative to SKILL.md"),
  "unpinned-url": dialectRule("unpinned-url", "A link to a GitHub file is pinned to a commit"),
  "unarchived-url": dialectRule(
    "unarchived-url",
    "A link to another web page is an archived copy on web.archive.org",
  ),
};
