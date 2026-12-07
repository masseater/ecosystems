import { groupsOf } from "@r_masseater/node-repo/text";
import { Match, Option, Predicate, Result, String as Str, pipe } from "effect";

import type { RepositoryUses, Uses } from "#/presets/audit-workflows/common-model.ts";
import type { RemoteTarget, RemoteUrl } from "#/presets/audit-workflows/pre-commit-model.ts";

/**
 * A parsed pattern over action references, from an exact repository, path and ref down to any
 * action, ranked by how specific it is.
 */
export type UsesPattern =
  | {
      readonly type: "exact-with-ref";
      readonly owner: string;
      readonly repo: string;
      readonly subpath: Option.Option<string>;
      readonly gitRef: string;
    }
  | {
      readonly type: "exact-path";
      readonly owner: string;
      readonly repo: string;
      readonly subpath: string;
    }
  | { readonly type: "exact-repo"; readonly owner: string; readonly repo: string }
  | { readonly type: "in-repo"; readonly owner: string; readonly repo: string }
  | { readonly type: "in-owner"; readonly owner: string }
  | { readonly type: "any" };

/** A GitHub owner and repository, with the owner/repo text they form. */
export interface Slug {
  readonly owner: string;
  readonly repo: string;
  readonly full: string;
}

/**
 * A reference to a remote repository at a git ref, from a workflow uses or from a pre-commit
 * repository URL.
 */
export type RepoRef =
  | { readonly type: "uses"; readonly uses: RepositoryUses }
  | { readonly type: "url"; readonly slug: Option.Option<Slug>; readonly gitRef: string };

/**
 * Matches the owner/repo[/subpath][@ref] text of a uses pattern, allowing * for the repository or
 * subpath.
 * @hime5 fu4.uses.pattern-syntax
 */
const PATTERN =
  /^(?<owner>[\p{L}\p{N}_-]+)\/(?<repo>[\p{L}\p{N}_.-]+|\*)(?:\/(?<subpath>(?:(?![@*])[!-~])+|\*))?(?:@(?<ref>(?:(?!\*)[!-~])+))?$/iu;

/**
 * Matches a full 40 character commit SHA, the only ref that pins an action immutably.
 * @hime5 fu4.uses.commit-sha
 */
export const COMMIT = /^[0-9a-fA-F]{40}$/u;

/**
 * Pattern kinds from most to least specific, so the most specific matching pattern decides.
 * @hime5 fu4.uses.pattern-ranks
 */
const RANKS: readonly UsesPattern["type"][] = [
  "exact-with-ref",
  "exact-path",
  "exact-repo",
  "in-repo",
  "in-owner",
  "any",
];

/**
 * Suffix a repository URL may end with, removed before reading its owner and repository.
 * @hime5 fu4.uses.git-suffix
 */
const GIT_SUFFIX = ".git";

/**
 * Number of pieces a GitHub URL path splits into on slashes: an empty leading piece, the owner and
 * the repository.
 * @hime5 fu4.uses.url-parts
 */
const URL_PARTS = 3;

/**
 * Length of the slash that starts a URL path, cut off to form the owner/repo text.
 * @hime5 fu4.uses.leading-slash
 */
const LEADING_SLASH = 1;

/**
 * Index the URL path is sliced from when dropping its .git suffix.
 * @hime5 fu4.uses.slice-start
 */
const START = 0;

/** Compares owner or repository names case-insensitively, as GitHub does. */
const same = (left: string, right: string): boolean =>
  Str.toLowerCase(left) === Str.toLowerCase(right);

/**
 * Rejects pattern combinations that make no sense, such as a subpath under any repository or a ref
 * on any subpath.
 */
const isInvalid = (
  repo: string,
  subpath: Option.Option<string>,
  gitRef: Option.Option<string>,
): boolean =>
  (repo === "*" && Option.isSome(subpath)) ||
  (Option.contains(subpath, "*") && Option.isSome(gitRef));

/**
 * Pattern for text without a subpath or ref, matching one repository or every repository of an
 * owner.
 */
const bareRepo = (owner: string, repo: string): UsesPattern => {
  if (repo === "*") {
    return { type: "in-owner", owner };
  }
  return { type: "exact-repo", owner, repo };
};

/**
 * Builds a pattern from the groups the pattern syntax captured, or an error for an invalid
 * combination.
 */
const patternOf =
  (text: string) =>
  (groups: Readonly<Partial<Record<string, string>>>): Result.Result<UsesPattern, string> => {
    const { owner = "", repo = "" } = groups;
    const subpath = Option.fromNullishOr(groups["subpath"]);
    const gitRef = Option.fromNullishOr(groups["ref"]);
    if (Option.isNone(subpath) && Option.isNone(gitRef)) {
      return Result.succeed(bareRepo(owner, repo));
    }
    if (isInvalid(repo, subpath, gitRef)) {
      return Result.fail(`invalid pattern: ${text}`);
    }
    if (Option.contains(subpath, "*")) {
      return Result.succeed({ type: "in-repo", owner, repo });
    }
    return Option.match(gitRef, {
      onNone: () =>
        Result.succeed({
          type: "exact-path",
          owner,
          repo,
          subpath: Option.getOrElse(subpath, () => ""),
        }),
      onSome: (ref) =>
        Result.succeed({ type: "exact-with-ref", owner, repo, subpath, gitRef: ref }),
    });
  };

/** Parses the text of a uses pattern from a rule's configuration. */
export const parsePattern = (text: string): Result.Result<UsesPattern, string> => {
  if (text === "*") {
    return Result.succeed({ type: "any" });
  }
  return pipe(
    groupsOf(PATTERN)(text),
    Result.fromOption(() => `invalid pattern: ${text}`),
    Result.flatMap(patternOf(text)),
  );
};

/** Writes a pattern back as the text a user would configure. */
export const displayPattern: (pattern: UsesPattern) => string = Match.type<UsesPattern>().pipe(
  Match.discriminatorsExhaustive("type")({
    any: () => "*",
    "in-owner": (pattern) => `${pattern.owner}/*`,
    "in-repo": (pattern) => `${pattern.owner}/${pattern.repo}/*`,
    "exact-repo": (pattern) => `${pattern.owner}/${pattern.repo}`,
    "exact-path": (pattern) => `${pattern.owner}/${pattern.repo}/${pattern.subpath}`,
    "exact-with-ref": (pattern) =>
      Option.match(pattern.subpath, {
        onNone: () => `${pattern.owner}/${pattern.repo}@${pattern.gitRef}`,
        onSome: (subpath) => `${pattern.owner}/${pattern.repo}/${subpath}@${pattern.gitRef}`,
      }),
  }),
);

/** Fields of a pattern used to order patterns of the same kind. */
const fieldsOf: (pattern: UsesPattern) => readonly string[] = Match.type<UsesPattern>().pipe(
  Match.discriminatorsExhaustive("type")({
    any: () => [],
    "in-owner": (pattern) => [pattern.owner],
    "in-repo": (pattern) => [pattern.owner, pattern.repo],
    "exact-repo": (pattern) => [pattern.owner, pattern.repo],
    "exact-path": (pattern) => [pattern.owner, pattern.repo, pattern.subpath],
    "exact-with-ref": (pattern) => [
      pattern.owner,
      pattern.repo,
      Option.getOrElse(pattern.subpath, () => ""),
      pattern.gitRef,
    ],
  }),
);

/** Sort key putting more specific patterns first. */
export const patternKey = (pattern: UsesPattern): readonly [number, readonly string[]] => [
  RANKS.indexOf(pattern.type),
  fieldsOf(pattern),
];

/** Tells whether two references name the same repository, ignoring case. */
const sameRepo = (
  left: { readonly owner: string; readonly repo: string },
  right: { readonly owner: string; readonly repo: string },
): boolean => same(left.owner, right.owner) && same(left.repo, right.repo);

/** Compares two optional subpaths of an action reference. */
const subpathEquals = Option.makeEquivalence(Str.Equivalence);

/** Tells whether a pattern covers an action reference. */
const matchesUses = (
  uses: Pick<RepositoryUses, "gitRef" | "owner" | "repo" | "subpath">,
): ((pattern: UsesPattern) => boolean) =>
  Match.type<UsesPattern>().pipe(
    Match.discriminatorsExhaustive("type")({
      "exact-with-ref": (pattern) =>
        sameRepo(uses, pattern) &&
        subpathEquals(uses.subpath, pattern.subpath) &&
        uses.gitRef === pattern.gitRef,
      "exact-path": (pattern) =>
        sameRepo(uses, pattern) && Option.contains(uses.subpath, pattern.subpath),
      "exact-repo": (pattern) => sameRepo(uses, pattern) && Option.isNone(uses.subpath),
      "in-repo": (pattern) => sameRepo(uses, pattern),
      "in-owner": (pattern) => same(uses.owner, pattern.owner),
      any: () => true,
    }),
  );

/**
 * Tells whether a pattern covers a repository reference, which a URL only does when it points at
 * GitHub.
 */
export const patternMatches =
  (pattern: UsesPattern) =>
  (ref: RepoRef): boolean => {
    if (ref.type === "uses") {
      return matchesUses(ref.uses)(pattern);
    }
    return pipe(
      ref.slug,
      Option.exists((slug) =>
        matchesUses({ ...slug, gitRef: ref.gitRef, subpath: Option.none() })(pattern),
      ),
    );
  };

/** Wraps a workflow uses as a repository reference. */
export const usesRef = (uses: RepositoryUses): RepoRef => ({ type: "uses", uses });

/** Drops a trailing .git from a repository path. */
const withoutGitSuffix = (pathname: string): string => {
  if (Str.endsWith(GIT_SUFFIX)(pathname)) {
    return Str.slice(START, pathname.length - GIT_SUFFIX.length)(pathname);
  }
  return pathname;
};

/** Reads the owner and repository from a GitHub URL path of exactly two segments. */
const slugOf = (path: string): Option.Option<Slug> => {
  const parts = Str.split("/")(path);
  const [empty, owner, repo] = parts;
  if (
    parts.length !== URL_PARTS ||
    empty !== "" ||
    !Predicate.isString(owner) ||
    !Predicate.isString(repo)
  ) {
    return Option.none();
  }
  return Option.liftPredicate(
    { owner, repo, full: Str.slice(LEADING_SLASH)(path) },
    () => Str.isNonEmpty(owner) && Str.isNonEmpty(repo),
  );
};

/**
 * Reference for a pre-commit repository given as a URL, with an owner and repository only on
 * github.com.
 */
export const urlRef =
  (url: RemoteUrl) =>
  (gitRef: string): RepoRef => {
    if (url.hostname !== "github.com") {
      return { type: "url", slug: Option.none(), gitRef };
    }
    const path = withoutGitSuffix(url.pathname);
    return { type: "url", slug: slugOf(path), gitRef };
  };

/** Reference for a pre-commit repository given in scp form such as git@github.com:owner/repo. */
const scpRef =
  (host: string, path: string) =>
  (gitRef: string): RepoRef => {
    if (host !== "github.com") {
      return { type: "url", slug: Option.none(), gitRef };
    }
    return { type: "url", slug: slugOf(`/${withoutGitSuffix(path)}`), gitRef };
  };

/** Reference for a pre-commit repository target in either URL or scp form. */
export const targetRef = (target: RemoteTarget): ((gitRef: string) => RepoRef) => {
  if (target.type === "scp") {
    return scpRef(target.host, target.path);
  }
  return urlRef(target.url);
};

/** Text a pre-commit repository target was written as, for messages. */
export const targetText = (target: RemoteTarget): string => {
  if (target.type === "url") {
    return target.url.href;
  }
  if (target.type === "scp") {
    return target.raw;
  }
  return target.path;
};

/** Git ref a repository reference points at. */
export const refGitRef = (ref: RepoRef): string => {
  if (ref.type === "uses") {
    return ref.uses.gitRef;
  }
  return ref.gitRef;
};

/** Owner and repository a reference names, when they are known. */
export const refSlug = (ref: RepoRef): Option.Option<Slug> => {
  if (ref.type === "uses") {
    return Option.some({ owner: ref.uses.owner, repo: ref.uses.repo, full: ref.uses.slug });
  }
  return ref.slug;
};

/** Git ref of a reference when it is a full commit SHA. */
export const commitRef = (ref: RepoRef): Option.Option<string> =>
  Option.liftPredicate(refGitRef(ref), (each) => COMMIT.test(each));

/** Git ref of a reference when it is a branch or tag rather than a commit SHA. */
export const symbolicRef = (ref: RepoRef): Option.Option<string> =>
  Option.liftPredicate(refGitRef(ref), (each) => !COMMIT.test(each));

/**
 * Tells whether a reference falls under a configured pattern text, never matching an invalid
 * pattern.
 */
export const repoMatches =
  (template: string) =>
  (ref: RepoRef): boolean =>
    pipe(
      Result.getSuccess(parsePattern(template)),
      Option.exists((pattern) => patternMatches(pattern)(ref)),
    );

/** Tells whether a workflow uses falls under a configured pattern text. */
export const usesMatches =
  (template: string) =>
  (uses: RepositoryUses): boolean =>
    repoMatches(template)(usesRef(uses));

/**
 * Tells whether an action reference has no version at all, as a local action or an untagged
 * unhashed Docker image.
 */
export const isUnpinned = (uses: Uses): boolean => {
  if (uses.type === "docker") {
    return Option.isNone(uses.hash) && Option.isNone(uses.tag);
  }
  return uses.type === "local";
};

/** Tells whether a remote action is not pinned to a content hash or commit SHA. */
export const isUnhashed = (uses: Uses): boolean => {
  if (uses.type === "local") {
    return false;
  }
  if (uses.type === "repository") {
    return !COMMIT.test(uses.gitRef);
  }
  return Option.isNone(uses.hash);
};
