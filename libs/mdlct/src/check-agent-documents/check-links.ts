import { descendants, destinationOf } from "@r_masseater/y8/rules";
import type { MarkdownNode, RuleContext } from "@r_masseater/y8/rules";
import { Array as Arr, Boolean as Bool, Match, Option, String as Str, pipe } from "effect";

import {
  ARCHIVED_URL,
  GITHUB_URL,
  WEB_URL,
  isSkillUrl,
  keyOf,
  parseSkillUrl,
} from "#/skill/index.ts";
import type { SkillIndex } from "#/skill/index.ts";

import type { Finding, RuleId } from "./finding.ts";

/** @hime5 mdlct.check-links.scheme URL scheme prefix that marks a link as external rather than a relative path. */
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;

/** @hime5 mdlct.check-links.github-file GitHub file, tree or raw link, capturing the branch, tag or commit it points to. */
const GITHUB_FILE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:blob|tree|raw)\/(?<ref>[^/#?]+)/u;

/** @hime5 mdlct.check-links.github-raw raw.githubusercontent.com link, capturing the revision it points to. */
const GITHUB_RAW = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(?<ref>[^/#?]+)/u;

/** @hime5 mdlct.check-links.github-gist Gist link, capturing the revision when the link names one. */
const GITHUB_GIST = /^https:\/\/gist\.github\.com\/[^/]+\/[0-9a-f]+(?:\/(?<ref>[^/#?]+))?/u;

/** @hime5 mdlct.check-links.no-ref Wording used in the finding for a gist link that names no revision. */
const NO_REF = "the latest revision";

/** @hime5 mdlct.check-links.commit Full 40-character commit SHA, the only pin accepted for a GitHub link. */
const COMMIT = /^[0-9a-f]{40}$/u;

/** @hime5 mdlct.check-links.suffix Query or fragment at the end of a link, stripped before judging the path. */
const SUFFIX = /[?#].*$/u;

/** @hime5 mdlct.check-links.separator Leading slash that marks a link path as absolute. */
const SEPARATOR = "/";

/** @hime5 mdlct.check-links.none Empty result of a link check that found nothing. */
const NONE: readonly Finding[] = [];

type Report = (rule: RuleId, message: string) => Finding;

interface Place {
  readonly index: SkillIndex;
  readonly report: Report;
}

const reporterOf =
  (node: MarkdownNode): Report =>
  (rule, message) => ({ rule, node, message });

const checkSkillUrl = ({ index, report }: Place, url: string): readonly Finding[] =>
  Option.match(parseSkillUrl(url), {
    onNone: () => [report("reference-form", `"${url}" must be written as <skill:package#skill>.`)],
    onSome: (reference) =>
      Bool.match(index.hasSkill(reference), {
        onTrue: () => NONE,
        onFalse: () => [
          report(
            "reference-target",
            `${keyOf(reference)} is not a skill of this repository or of an installed package.`,
          ),
        ],
      }),
  });

const checkRelative = (place: Place, url: string): readonly Finding[] => {
  const path = Str.replace(SUFFIX, "")(url);
  return Match.value(path).pipe(
    Match.when("", () => NONE),
    Match.when(Str.startsWith(SEPARATOR), () => [
      place.report("absolute-path", `"${url}" must be a path relative to this file.`),
    ]),
    Match.orElse(() => NONE),
  );
};

const refOf = (url: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(GITHUB_FILE.exec(url) ?? GITHUB_RAW.exec(url) ?? GITHUB_GIST.exec(url)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.map((groups) => groups["ref"] ?? NO_REF),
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
  Bool.match(ARCHIVED_URL.test(url), {
    onTrue: () => NONE,
    onFalse: () => [
      report(
        "unarchived-url",
        `"${url}" must be an archived copy, https://web.archive.org/web/<14-digit time>/<url>.`,
      ),
    ],
  });

const checkLink =
  (index: SkillIndex) =>
  (node: MarkdownNode): readonly Finding[] => {
    const place: Place = { index, report: reporterOf(node) };
    return Option.match(destinationOf(node), {
      onNone: () => NONE,
      onSome: (destination) =>
        Match.value(destination).pipe(
          Match.when(isSkillUrl, (url) => checkSkillUrl(place, url)),
          Match.when(
            (url) => GITHUB_URL.test(url),
            (url) => checkGithub(place, url),
          ),
          Match.when(
            (url) => WEB_URL.test(url),
            (url) => checkPage(place, url),
          ),
          Match.when(
            (url) => SCHEME.test(url),
            () => NONE,
          ),
          Match.orElse((url) => checkRelative(place, url)),
        ),
    });
  };

/** @internal */
export const checkLinks = (context: RuleContext, index: SkillIndex): readonly Finding[] =>
  pipe(
    descendants(context.root),
    Arr.filter((node) => node.type === "link"),
    Arr.flatMap(checkLink(index)),
  );
