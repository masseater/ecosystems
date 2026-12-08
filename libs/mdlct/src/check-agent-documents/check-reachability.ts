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

/**
 * File that every skill folder opens with, where reachability starts.
 * @hime5 mdlct.check-reachability.skill-md
 */
const SKILL_MD = "SKILL.md";
/**
 * Extension of the documents a skill links to.
 * @hime5 mdlct.check-reachability.markdown
 */
const MARKDOWN = ".md";
/**
 * Matches a link that leaves the skill folder: a URL scheme, a protocol-relative or rooted path, or an in-page anchor.
 * @hime5 mdlct.check-reachability.scheme
 */
const SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/iu;
/**
 * Matches the query or fragment after a link's path, which does not name a file.
 * @hime5 mdlct.check-reachability.suffix
 */
const SUFFIX = /[?#].*$/u;
/**
 * Matches a use case or reference of a skill and captures the skill folder it belongs to.
 * @hime5 mdlct.check-reachability.lower
 */
const LOWER = /^(?<skill>(?:.*\/)?skills\/[^/]+)\/(?:usecases|references)\/.+\.md$/u;
/**
 * Message for a use case or reference that no relative link chain from SKILL.md reaches.
 * @hime5 mdlct.check-reachability.unreachable
 */
const UNREACHABLE =
  "Link this document from SKILL.md, or from a use case or reference that SKILL.md reaches through relative links.";

/** Markdown files inside the same skill that a document links to with relative links. */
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

/** Every document of a skill that SKILL.md reaches by following relative links. */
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

/**
 * Reachable documents per skill, kept per file listing so each skill is walked once per lint run.
 * @hime5 mdlct.check-reachability.cache
 */
const cache = new WeakMap<RuleContext["filesUnder"], Map<string, ReadonlySet<string>>>();

/** Documents of a skill that SKILL.md reaches, walked once and then read from the cache. */
const reachableOf = (context: RuleContext, skill: string): ReadonlySet<string> =>
  cache
    .getOrInsertComputed(context.filesUnder, () => new Map<string, ReadonlySet<string>>())
    .getOrInsertComputed(skill, () => reachableFrom(context, skill));

/**
 * Reports a use case or reference that SKILL.md does not reach through relative links, since an agent
 * that loads the skill never finds it.
 * @internal
 */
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
