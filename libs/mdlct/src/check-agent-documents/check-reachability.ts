import { MARKDOWN_EXTENSION, SKILL_FILE } from "@r_masseater/glossary";
import { isInside, join } from "@r_masseater/quinvaro";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { RuleContext } from "#/check-agent-documents/y8-types.ts";
import { linkedFile, linksOf, readMarkdown } from "#/skill/index.ts";

import { FIRST_LINE } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { skillPlaceOf } from "./skill-place.ts";

/** @hime5 mdlct.check-reachability.lower-directories */
const LOWER_DIRECTORIES: ReadonlySet<string> = new Set(["usecases", "references"]);

/** @hime5 mdlct.check-reachability.unreachable */
const UNREACHABLE =
  "Link this document from SKILL.md, or from a use case or reference that SKILL.md reaches through relative links.";

/** @hime5 mdlct.check-reachability.walk */
interface Walk {
  readonly reached: Set<string>;
  readonly unread: Iterable<string>;
}

const walkFrom = (root: string): Walk => {
  const reached = new Set([join(root)(SKILL_FILE)]);
  return { reached, unread: reached.values() };
};

/** @hime5 mdlct.check-reachability.walks */
const walks = new WeakMap<RuleContext["filesUnder"], Map<string, Walk>>();

const linkedDocuments = (context: RuleContext, file: string): readonly string[] =>
  pipe(
    Option.fromNullishOr(context.readText(file)),
    Option.toArray,
    Arr.flatMap((text) => linksOf(readMarkdown(text))),
    Arr.flatMap(({ url }) => Option.toArray(linkedFile(file)(url))),
    Arr.filter(Str.endsWith(MARKDOWN_EXTENSION)),
  );

const isReached = (context: RuleContext, root: string): boolean => {
  const { reached, unread } = walks
    .getOrInsertComputed(context.filesUnder, () => new Map<string, Walk>())
    .getOrInsertComputed(root, walkFrom);
  if (reached.has(context.filename)) {
    return true;
  }
  for (const file of unread) {
    for (const target of pipe(linkedDocuments(context, file), Arr.filter(isInside(root)))) {
      reached.add(target);
    }
    if (reached.has(context.filename)) {
      return true;
    }
  }
  return false;
};

/** @internal */
export const checkReachability = (context: RuleContext): readonly Finding[] =>
  pipe(
    skillPlaceOf(context),
    Option.filter(({ below }) =>
      pipe(
        Arr.head(below),
        Option.exists((directory) => LOWER_DIRECTORIES.has(directory)),
      ),
    ),
    Option.filter(({ root }) => !isReached(context, root)),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (): readonly Finding[] => [
        { rule: "unreachable-document", line: FIRST_LINE, message: UNREACHABLE },
      ],
    }),
  );
