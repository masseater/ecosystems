import type { RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import {
  FRONTMATTER_LINE,
  directoryOf,
  joinPath,
  linksOf,
  readSkillDocument,
} from "#/skill/index.ts";

import type { Finding } from "./finding.ts";

/** @hime5 mdlct.check-reachability.skill-md */
const SKILL_MD = "SKILL.md";
/** @hime5 mdlct.check-reachability.markdown */
const MARKDOWN = ".md";
/** @hime5 mdlct.check-reachability.scheme */
const SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/iu;
/** @hime5 mdlct.check-reachability.suffix */
const SUFFIX = /[?#].*$/u;
/** @hime5 mdlct.check-reachability.lower */
const LOWER = /^(?<skill>(?:.*\/)?skills\/[^/]+)\/(?:usecases|references)\/.+\.md$/u;
/** @hime5 mdlct.check-reachability.unreachable */
const UNREACHABLE =
  "Link this document from SKILL.md, or from a use case or reference that SKILL.md reaches through relative links.";

const targetsOf = (context: RuleContext, file: string, skill: string): readonly string[] =>
  pipe(
    Option.fromNullishOr(context.readText(file)),
    Option.map((text) => linksOf(readSkillDocument(text))),
    Option.getOrElse(() => []),
    Arr.flatMap((link) =>
      pipe(
        Option.liftPredicate(link.url, (url) => !SCHEME.test(url)),
        Option.map((url) => joinPath(directoryOf(file), Str.replace(SUFFIX, "")(url))),
        Option.filter(
          (target) => Str.endsWith(MARKDOWN)(target) && Str.startsWith(`${skill}/`)(target),
        ),
        Option.toArray,
      ),
    ),
  );

const reachableFrom = (context: RuleContext, skill: string): ReadonlySet<string> => {
  const reached = new Set<string>();
  const pending = [`${skill}/${SKILL_MD}`];
  for (const file of pending) {
    for (const target of targetsOf(context, file, skill)) {
      if (!reached.has(target)) {
        reached.add(target);
        pending.push(target);
      }
    }
  }
  return reached;
};

/** @hime5 mdlct.check-reachability.cache */
const cache = new WeakMap<RuleContext["filesUnder"], Map<string, ReadonlySet<string>>>();

const reachableOf = (context: RuleContext, skill: string): ReadonlySet<string> =>
  cache
    .getOrInsertComputed(context.filesUnder, () => new Map<string, ReadonlySet<string>>())
    .getOrInsertComputed(skill, () => reachableFrom(context, skill));

/** @internal */
export const checkReachability = (context: RuleContext): readonly Finding[] =>
  pipe(
    Option.fromNullishOr(LOWER.exec(context.filename)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMapNullishOr((groups) => groups["skill"]),
    Option.filter((skill) => !reachableOf(context, skill).has(context.filename)),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (): readonly Finding[] => [
        { rule: "unreachable-document", line: FRONTMATTER_LINE, message: UNREACHABLE },
      ],
    }),
  );
