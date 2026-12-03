import {
  Array as Arr,
  Boolean as Bool,
  Match,
  Option,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import type { Definition, Link } from "mdast";
import { visit } from "unist-util-visit";

import { isSkillUrl, keyOf, lineOf, parseSkillUrl } from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

import type { Finding, Repository, RuleId, SkillFile } from "./finding.ts";

const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;
const WEB = /^https?:\/\//iu;
const GITHUB_FILE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:blob|tree|raw)\/(?<ref>[^/#?]+)/u;
const GITHUB_RAW = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(?<ref>[^/#?]+)/u;
const GITHUB = /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\//u;
const ARCHIVED = /^https:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\//u;
const COMMIT = /^[0-9a-f]{40}$/u;
const SUFFIX = /[?#].*$/u;
const SEPARATOR = "/";
const PARENT = "..";
const CURRENT = ".";
const LAST_SEGMENT = 1;
const NONE: readonly Finding[] = [];

interface Target {
  readonly url: string;
  readonly line: number;
}

type Report = (rule: RuleId, message: string) => Finding;

interface Place {
  readonly skill: SkillFile;
  readonly repository: Repository;
  readonly report: Report;
}

const targetsOf = (document: SkillDocument): readonly Target[] => {
  const found: Target[] = [];
  const add = (linked: Link | Definition): void => {
    found.push({ url: linked.url, line: lineOf(document, linked) });
  };
  visit(document.tree, "link", add);
  visit(document.tree, "definition", add);
  return found;
};

const reporterOf =
  (skill: SkillFile, target: Target): Report =>
  (rule, message) => ({ rule, file: skill.file, line: target.line, message });

const stepInto = (parts: readonly string[], part: string): readonly string[] =>
  Match.value(part).pipe(
    Match.when(PARENT, () => Arr.dropRight(parts, LAST_SEGMENT)),
    Match.when(CURRENT, () => parts),
    Match.when("", () => parts),
    Match.orElse((name) => Arr.append(parts, name)),
  );

const joinPath = (directory: string, relative: string): string => {
  let parts: readonly string[] = [];
  for (const part of Str.split(SEPARATOR)(`${directory}${SEPARATOR}${relative}`)) {
    parts = stepInto(parts, part);
  }
  return Arr.join(parts, SEPARATOR);
};

const directoryOf = (file: string): string =>
  pipe(file, Str.split(SEPARATOR), Arr.dropRight(LAST_SEGMENT), Arr.join(SEPARATOR));

const decoded = (path: string): string =>
  pipe(
    Option.liftThrowable(decodeURI)(path),
    Option.getOrElse(() => path),
  );

const checkSkillUrl = ({ repository, report }: Place, url: string): readonly Finding[] =>
  Option.match(parseSkillUrl(url), {
    onNone: () => [report("reference-form", `"${url}" must be written as <skill:package#skill>.`)],
    onSome: (reference) =>
      Bool.match(repository.skills.has(keyOf(reference)), {
        onTrue: () => NONE,
        onFalse: () => [
          report(
            "reference-target",
            `${keyOf(reference)} is not a skill of this repository or of an installed package.`,
          ),
        ],
      }),
  });

const checkResolved = (place: Place, url: string, path: string): readonly Finding[] => {
  const { skill, repository, report } = place;
  const resolved = joinPath(directoryOf(skill.file), decoded(path));
  return Bool.match(repository.paths.has(resolved), {
    onTrue: () => NONE,
    onFalse: () => [report("link-target", `"${url}" points to ${resolved}, which does not exist.`)],
  });
};

const checkRelative = (place: Place, url: string): readonly Finding[] => {
  const path = Str.replace(SUFFIX, "")(url);
  return Match.value(path).pipe(
    Match.when("", () => NONE),
    Match.when(Str.startsWith(SEPARATOR), () => [
      place.report("absolute-path", `"${url}" must be a path relative to SKILL.md.`),
    ]),
    Match.orElse(() => checkResolved(place, url, path)),
  );
};

const refOf = (url: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(GITHUB_FILE.exec(url) ?? GITHUB_RAW.exec(url)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "ref")),
  );

const checkGithub = ({ report }: Place, url: string): readonly Finding[] =>
  pipe(
    refOf(url),
    Option.filter((ref) => !COMMIT.test(ref)),
    Option.match({
      onNone: () => NONE,
      onSome: (ref) => [
        report("unpinned-url", `"${url}" points to "${ref}"; pin it to a full commit SHA.`),
      ],
    }),
  );

const checkPage = ({ report }: Place, url: string): readonly Finding[] =>
  Bool.match(ARCHIVED.test(url), {
    onTrue: () => NONE,
    onFalse: () => [
      report(
        "unarchived-url",
        `"${url}" must be an archived copy, https://web.archive.org/web/<14-digit time>/<url>.`,
      ),
    ],
  });

const checkTarget =
  (skill: SkillFile, repository: Repository) =>
  (target: Target): readonly Finding[] => {
    const place: Place = { skill, repository, report: reporterOf(skill, target) };
    return Match.value(target.url).pipe(
      Match.when(isSkillUrl, (url) => checkSkillUrl(place, url)),
      Match.when(
        (url) => GITHUB.test(url),
        (url) => checkGithub(place, url),
      ),
      Match.when(
        (url) => WEB.test(url),
        (url) => checkPage(place, url),
      ),
      Match.when(
        (url) => SCHEME.test(url),
        () => NONE,
      ),
      Match.orElse((url) => checkRelative(place, url)),
    );
  };

/** @internal */
export const checkLinks = (
  skill: SkillFile,
  document: SkillDocument,
  repository: Repository,
): readonly Finding[] => pipe(targetsOf(document), Arr.flatMap(checkTarget(skill, repository)));

/** @internal */
export const skillUrlsOf = (document: SkillDocument): readonly string[] =>
  pipe(
    targetsOf(document),
    Arr.map((target) => target.url),
    Arr.filter(isSkillUrl),
  );
