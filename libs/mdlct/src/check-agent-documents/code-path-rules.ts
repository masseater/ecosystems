import { segments } from "@r_masseater/quinvaro/path";
import { TAG } from "@r_masseater/y8";
import { defineRule, descendants, directoryOf, joinPath, normalized } from "@r_masseater/y8/rules";
import type { MarkdownNode, Rule, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

import { scriptMentions } from "#/skill/index.ts";

/** @hime5 mdlct.code-path-rules.backticks */
const BACKTICK = "`";

/** @hime5 mdlct.code-path-rules.step */
const ONE = 1;

/** @hime5 mdlct.code-path-rules.nested-segments */
const TWO = 2;

/** @hime5 mdlct.code-path-rules.zero */
const ZERO = 0;

const stripEdgeBackticks = (text: string): string => {
  let trimmed = text;
  while (Str.startsWith(BACKTICK)(trimmed)) {
    trimmed = Str.slice(ONE)(trimmed);
  }
  while (Str.endsWith(BACKTICK)(trimmed)) {
    trimmed = Str.slice(ZERO, trimmed.length - ONE)(trimmed);
  }
  return trimmed;
};

/** @hime5 mdlct.code-path-rules.not-a-path */
const NOT_A_PATH = /[\s<>*{}$~:@#?=,;'"|\\]/u;

const isNestedPath = (text: string): boolean => segments(text).length >= TWO;

/** @hime5 mdlct.code-path-rules.separator */
const SEPARATOR = "/";

/** @hime5 mdlct.code-path-rules.export-prefix */
const EXPORT_PREFIX = "./";

/** @hime5 mdlct.code-path-rules.root */
const ROOT = "";

/** @hime5 mdlct.code-path-rules.from-root */
const FROM_ROOT = "fromRoot";

const spanText =
  (context: RuleContext) =>
  (node: MarkdownNode): string =>
    stripEdgeBackticks(context.textOf(node));

const looksLikePath = (text: string): boolean =>
  isNestedPath(text) &&
  !NOT_A_PATH.test(text) &&
  !Str.startsWith(SEPARATOR)(text) &&
  !Str.startsWith(EXPORT_PREFIX)(text);

const fromRoot = (context: RuleContext): boolean =>
  pipe(
    Option.fromNullishOr(context.options[FROM_ROOT]),
    Option.filter(Predicate.isBoolean),
    Option.getOrElse(() => true),
  );

const basesOf = (context: RuleContext): readonly string[] => {
  const own = directoryOf(context.filename);
  if (fromRoot(context) && own !== ROOT) {
    return [own, ROOT];
  }
  return [own];
};

const resolvedIn =
  (context: RuleContext, path: string) =>
  (base: string): Option.Option<string> => {
    const start = joinPath(base, Arr.headNonEmpty(segments(path)));
    return pipe(
      normalized(start),
      Option.filter(context.exists),
      Option.flatMap(() => normalized(joinPath(base, path))),
    );
  };

/** @hime5 mdlct.code-path-rules.code-path-exists */
export const codePathExists: Rule = defineRule({
  meta: {
    description:
      "A path in a code span that starts at an existing directory points to a file or directory in the repository",
  },
  create: (context) => ({
    document: (): void => {
      const spans = pipe(
        descendants(context.root),
        Arr.filter((node) => node.type === TAG.code),
        Arr.map((node) => ({ node, path: spanText(context)(node) })),
        Arr.filter(({ path }) => looksLikePath(path)),
      );
      for (const { node, path } of spans) {
        const candidates = pipe(
          basesOf(context),
          Arr.flatMap((base) => Option.toArray(resolvedIn(context, path)(base))),
        );
        if (
          Arr.isReadonlyArrayNonEmpty(candidates) &&
          !pipe(candidates, Arr.some(context.exists))
        ) {
          context.report({ node, message: `Path ${path} does not exist` });
        }
      }
    },
  }),
});

/** @hime5 mdlct.code-path-rules.skills-directory */
const SKILLS_DIRECTORY = "skills";

/** @hime5 mdlct.code-path-rules.scripts-part */
const SCRIPTS_PART = "scripts/";

/** @hime5 mdlct.code-path-rules.skill-root-depth */
const SKILL_ROOT_DEPTH = 2;

const skillRootOf = (file: string): Option.Option<string> => {
  const parts = segments(file);
  return pipe(
    parts,
    Arr.findLastIndex((part) => Str.Equivalence(part, SKILLS_DIRECTORY)),
    Option.filter((index) => index + SKILL_ROOT_DEPTH < parts.length),
    Option.map((index) => Arr.join(Arr.take(parts, index + SKILL_ROOT_DEPTH), SEPARATOR)),
  );
};

const scriptPartOf = (word: string): Option.Option<string> =>
  pipe(
    Str.indexOf(SCRIPTS_PART)(word),
    Option.map((index) => Str.slice(index)(word)),
  );

/** @hime5 mdlct.code-path-rules.script-commands-outside-skill-md */
export const scriptCommandsOutsideSkillMd: Rule = defineRule({
  meta: {
    description: `A Markdown file of a skill other than SKILL.md holds a command that runs one of the skill's scripts, though Claude Code replaces \${CLAUDE_SKILL_DIR} only in SKILL.md`,
  },
  create: (context) => ({
    document: (): void => {
      for (const root of Option.toArray(skillRootOf(context.filename))) {
        const found = pipe(
          scriptMentions(context.text),
          Arr.filter(({ kind }) => kind === "word"),
          Arr.flatMap((mention) =>
            pipe(
              scriptPartOf(mention.text),
              Option.filter((part) => context.exists(joinPath(root, part))),
              Option.map((part) => ({ mention, part })),
              Option.toArray,
            ),
          ),
        );
        for (const { mention, part } of found) {
          context.report({
            line: mention.line,
            column: mention.column,
            message: `${mention.text} runs ${part} from a file other than SKILL.md, where Claude Code does not replace \${CLAUDE_SKILL_DIR}. Write the command in SKILL.md as \${CLAUDE_SKILL_DIR}/${part}, and name the script here with a link instead.`,
          });
        }
      }
    },
  }),
});
