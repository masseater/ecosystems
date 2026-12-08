import { segments } from "@r_masseater/path-kit";
import { defineRule, descendants, directoryOf, joinPath, normalized } from "@r_masseater/y8/rules";
import type { MarkdownNode, Rule, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

/** @hime5 mdlct.code-path-rules.backticks Matches the backtick fences at either end of a code span, so only the text inside is checked as a path. */
const BACKTICKS = /^`+|`+$/gu;

/** @hime5 mdlct.code-path-rules.not-a-path Characters that never appear in a repository path, so a code span holding one is treated as code or prose rather than a file reference. */
const NOT_A_PATH = /[\s<>*{}$~:@#?=,;'"|\\]/u;

/** @hime5 mdlct.code-path-rules.nested Requires a slash between two other characters, so only spans naming something inside a directory are taken as paths. */
const NESTED = /[^/]\/[^/]/u;

/** @hime5 mdlct.code-path-rules.separator Path delimiter; a span that begins with it is absolute and is left unchecked. */
const SEPARATOR = "/";

/** @hime5 mdlct.code-path-rules.export-prefix Leading dot-slash of package export keys, which name subpaths rather than files and so are skipped. */
const EXPORT_PREFIX = "./";

/** @hime5 mdlct.code-path-rules.root Repository root as a directory, used as the second base a span may resolve against. */
const ROOT = "";

/** @hime5 mdlct.code-path-rules.from-root Option key that lets a configuration stop spans from being resolved against the repository root. */
const FROM_ROOT = "fromRoot";

const spanText =
  (context: RuleContext) =>
  (node: MarkdownNode): string =>
    Str.replaceAll(BACKTICKS, "")(context.textOf(node));

const looksLikePath = (text: string): boolean =>
  NESTED.test(text) &&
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

/** @hime5 mdlct.code-path-rules.code-path-exists Reports a code span whose leading directory exists but whose full path does not, catching file references left stale by a move or rename. */
export const codePathExists: Rule = defineRule({
  meta: {
    description:
      "A path in a code span that starts at an existing directory points to a file or directory in the repository",
  },
  create: (context) => ({
    document: (): void => {
      const spans = pipe(
        descendants(context.root),
        Arr.filter((node) => node.type === "code"),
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
