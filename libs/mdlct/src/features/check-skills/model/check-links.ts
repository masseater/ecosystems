import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Definition, Link, Nodes } from "mdast";
import { visit } from "unist-util-visit";

import { isSkillUrl, keyOf, parseSkillUrl } from "#/entities/skill/index.ts";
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
const FIRST_LINE = 1;

interface Target {
  readonly url: string;
  readonly line: number;
}

const targetsOf = (document: SkillDocument): readonly Target[] => {
  const found: Target[] = [];
  visit(document.tree, (node: Nodes) => {
    if (node.type === "link" || node.type === "definition") {
      const linked: Link | Definition = node;
      found.push({
        url: linked.url,
        line: (linked.position?.start.line ?? FIRST_LINE) + document.bodyOffset,
      });
    }
  });
  return found;
};

const finding =
  (skill: SkillFile, target: Target) =>
  (rule: RuleId, message: string): Finding => ({
    rule,
    file: skill.file,
    line: target.line,
    message,
  });

const joinPath = (directory: string, relative: string): string => {
  const parts: string[] = [];
  pipe(
    `${directory}/${relative}`,
    Str.split("/"),
    Arr.forEach((part) => {
      if (part === "..") {
        parts.pop();
      } else if (part !== "." && part !== "") {
        parts.push(part);
      }
    }),
  );
  return Arr.join(parts, "/");
};

const directoryOf = (file: string): string =>
  pipe(file, Str.split("/"), Arr.dropRight(1), Arr.join("/"));

const decoded = (path: string): string => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

const checkSkillUrl = (repository: Repository, report: ReturnType<typeof finding>, url: string) =>
  Option.match(parseSkillUrl(url), {
    onNone: () => [report("reference-form", `"${url}" must be written as <skill:package#skill>.`)],
    onSome: (reference) =>
      repository.skills.has(keyOf(reference))
        ? []
        : [
            report(
              "reference-target",
              `${keyOf(reference)} is not a skill of this repository or of an installed package.`,
            ),
          ],
  });

const checkRelative = (
  skill: SkillFile,
  repository: Repository,
  report: ReturnType<typeof finding>,
  url: string,
) => {
  const path = Str.replace(SUFFIX, "")(url);
  if (path === "") {
    return [];
  }
  if (Str.startsWith("/")(path)) {
    return [report("absolute-path", `"${url}" must be a path relative to SKILL.md.`)];
  }
  const resolved = joinPath(directoryOf(skill.file), decoded(path));
  return repository.paths.has(resolved)
    ? []
    : [report("link-target", `"${url}" points to ${resolved}, which does not exist.`)];
};

const refOf = (url: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(GITHUB_FILE.exec(url) ?? GITHUB_RAW.exec(url)),
    Option.flatMapNullishOr((found) => found.groups?.["ref"]),
  );

const checkWeb = (report: ReturnType<typeof finding>, url: string) => {
  if (GITHUB.test(url)) {
    return pipe(
      refOf(url),
      Option.filter((ref) => !COMMIT.test(ref)),
      Option.match({
        onNone: () => [],
        onSome: (ref) => [
          report("unpinned-url", `"${url}" points to "${ref}"; pin it to a full commit SHA.`),
        ],
      }),
    );
  }
  return ARCHIVED.test(url)
    ? []
    : [
        report(
          "unarchived-url",
          `"${url}" must be an archived copy, https://web.archive.org/web/<14-digit time>/<url>.`,
        ),
      ];
};

const checkTarget =
  (skill: SkillFile, repository: Repository) =>
  (target: Target): readonly Finding[] => {
    const report = finding(skill, target);
    if (isSkillUrl(target.url)) {
      return checkSkillUrl(repository, report, target.url);
    }
    if (WEB.test(target.url)) {
      return checkWeb(report, target.url);
    }
    if (SCHEME.test(target.url)) {
      return [];
    }
    return checkRelative(skill, repository, report, target.url);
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
