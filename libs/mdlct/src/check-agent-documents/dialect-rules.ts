import { SKILL_FILE, defineRule, directoryOf } from "@r_masseater/y8/rules";
import type { Rule, RuleContext } from "@r_masseater/y8/rules";
import {
  Array as Arr,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  Struct,
  pipe,
} from "effect";

import { keyOf } from "#/skill/index.ts";
import type { SkillIndex, SkillReference } from "#/skill/index.ts";

import { checkDocumentFrontmatter, checkFrontmatter } from "./check-frontmatter.ts";
import { checkHeadings } from "./check-headings.ts";
import { checkLinks } from "./check-links.ts";
import { checkReachability } from "./check-reachability.ts";
import type { Finding, RuleId } from "./finding.ts";

/**
 * Path delimiter used to split document paths and to join the installed skill location.
 * @hime5 mdlct.dialect-rules.separator
 */
const SEPARATOR = "/";

/**
 * Repository root, under which every local skill file is collected.
 * @hime5 mdlct.dialect-rules.root
 */
const ROOT = "";

/**
 * Directory where installed packages, and the skills they ship, live.
 * @hime5 mdlct.dialect-rules.node-modules
 */
const NODE_MODULES = "node_modules";

/**
 * Directory inside a package that holds its skill folders.
 * @hime5 mdlct.dialect-rules.skills
 */
const SKILLS = "skills";

/**
 * File name of a skill's entry document, used to tell skills from use cases and references.
 * @hime5 mdlct.dialect-rules.skill-md
 */
const SKILL_MD = "SKILL.md";

/**
 * Reads the package name from the manifest that owns a file, which marks whether the file belongs
 * to a package at all.
 */
const nameOf = (context: RuleContext, file: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(context.manifestOf(file)),
    Option.flatMap((manifest) => Option.fromNullishOr(manifest.data["name"])),
    Option.filter(Predicate.isString),
  );

/**
 * Collects the package-and-skill keys of every skill defined in the repository, so references to
 * them resolve without an install.
 */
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

/** Location where an installed package's skill entry document would be found. */
const installedPath = (reference: SkillReference): string =>
  Arr.join([NODE_MODULES, reference.package, SKILLS, reference.skill, SKILL_MD], SEPARATOR);

/** Tells whether a referenced skill is present among installed packages. */
const installed = (context: RuleContext, reference: SkillReference): boolean => {
  const text = context.readText(installedPath(reference));
  return Option.isSome(Option.fromUndefinedOr(text));
};

/**
 * Caches the local skill keys per file listing, so they are collected once per lint run rather than
 * once per document.
 * @hime5 mdlct.dialect-rules.local-skill-index-cache
 */
const indexes = new WeakMap<RuleContext["filesUnder"], ReadonlySet<string>>();

/**
 * Builds the lookup that link checks use to decide whether a skill reference points at a real
 * skill.
 */
const indexOf = (context: RuleContext): SkillIndex => {
  const local = indexes.getOrInsertComputed(context.filesUnder, () => localKeysOf(context));
  return {
    hasSkill: (reference) => local.has(keyOf(reference)) || installed(context, reference),
  };
};

/** Last directory segment of the document's path, which a skill's name must equal. */
const directoryNameOf = (context: RuleContext): string =>
  pipe(
    Str.split(SEPARATOR)(directoryOf(context.filename)),
    Arr.last,
    Option.getOrElse(() => ROOT),
  );

/** Tells whether a file is a skill entry document rather than a use case or reference. */
const isSkillMd = (file: string): boolean =>
  Option.contains(Arr.last(Str.split(SEPARATOR)(file)), SKILL_MD);

/**
 * Checks frontmatter with the skill rules for an entry document and with the document rules for any
 * other file.
 */
const frontmatterFindingsOf = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.liftPredicate(context.filename, isSkillMd), {
    onNone: () => checkDocumentFrontmatter(context),
    onSome: () => checkFrontmatter(context, directoryNameOf(context)),
  });

/**
 * Runs every dialect check on a document that belongs to a package, and none on files outside one.
 */
const findingsOf = (context: RuleContext): readonly Finding[] =>
  Option.match(nameOf(context, context.filename), {
    onNone: (): readonly Finding[] => [],
    onSome: () => [
      ...frontmatterFindingsOf(context),
      ...checkHeadings(context),
      ...checkLinks(context, indexOf(context)),
      ...checkReachability(context),
    ],
  });

/**
 * Caches the findings per document root, so the shared checks run once while each dialect rule
 * reports only its own share.
 * @hime5 mdlct.dialect-rules.findings-cache
 */
const found = new WeakMap<object, readonly Finding[]>();

/**
 * Makes a rule that reports the cached findings tagged with one dialect check, so each check can be
 * turned on or off separately.
 */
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
          context.report(Struct.omit(finding, ["rule"]));
        }
      },
    }),
  });

/**
 * Rules enforcing the skill document dialect, from frontmatter and headings to skill reference form
 * and targets.
 * @hime5 mdlct.dialect-rules.dialect-rules
 */
export const DIALECT_RULES: Readonly<Record<RuleId, Rule>> = {
  frontmatter: dialectRule(
    "frontmatter",
    "The frontmatter of SKILL.md holds only name, description and the Claude Code fields",
  ),
  "document-frontmatter": dialectRule(
    "document-frontmatter",
    "A use case has frontmatter with description and at most metadata.keywords, and so has a reference unless its package is published, where a reference has none",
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
  "unreachable-document": dialectRule(
    "unreachable-document",
    "A use case or reference is linked from SKILL.md or from a document SKILL.md reaches",
  ),
  "absolute-path": dialectRule("absolute-path", "A link in a skill is relative to its file"),
  "unpinned-url": dialectRule("unpinned-url", "A link to a GitHub file is pinned to a commit"),
  "unarchived-url": dialectRule(
    "unarchived-url",
    "A link to another web page is an archived copy on web.archive.org",
  ),
};
