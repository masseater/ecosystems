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
const isNonRelative = (url: string): boolean =>
  URL.canParse(url) ||
  Str.startsWith("//")(url) ||
  Str.startsWith("/")(url) ||
  Str.startsWith("#")(url);

const stripSuffix = (url: string): string =>
  pipe(
    Str.split(url, "#"),
    Arr.head,
    Option.getOrElse(() => ""),
    (withoutHash) =>
      pipe(
        Str.split(withoutHash, "?"),
        Arr.head,
        Option.getOrElse(() => ""),
      ),
  );

/** @hime5 mdlct.check-reachability.lower */
const SKILLS_DIR = "skills";

/** @hime5 mdlct.check-reachability.lower-dirs */
const LOWER_DIRS: ReadonlySet<string> = new Set(["usecases", "references"]);

/** @hime5 mdlct.check-reachability.skill-name-offset */
const ONE = 1;

/** @hime5 mdlct.check-reachability.lower-dir-offset */
const TWO = 2;

/** @hime5 mdlct.check-reachability.lower-doc-offset */
const THREE = 3;

const skillRootOfLowerDocument = (filename: string): Option.Option<string> => {
  if (!Str.endsWith(MARKDOWN)(filename)) {
    return Option.none();
  }
  const parts = Str.split(filename, "/");
  return pipe(
    Arr.findFirstIndex(parts, (part) => part === SKILLS_DIR),
    Option.filter(
      (index) =>
        parts.length > index + THREE &&
        Option.exists(Arr.get(parts, index + ONE), Str.isNonEmpty) &&
        Option.exists(Arr.get(parts, index + TWO), (dir) => LOWER_DIRS.has(dir)),
    ),
    Option.map((index) => Arr.join(Arr.take(parts, index + TWO), "/")),
  );
};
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
        Option.liftPredicate(link.url, (url) => !isNonRelative(url)),
        Option.map((url) => joinPath(directoryOf(file), stripSuffix(url))),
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
    skillRootOfLowerDocument(context.filename),
    Option.filter((skill) => !reachableOf(context, skill).has(context.filename)),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (): readonly Finding[] => [
        { rule: "unreachable-document", line: FRONTMATTER_LINE, message: UNREACHABLE },
      ],
    }),
  );
