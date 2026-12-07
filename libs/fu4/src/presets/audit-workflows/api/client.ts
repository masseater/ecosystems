import { Array as Arr, Cache, Effect, Option, Schema } from "effect";

import { GitHubError } from "#/presets/audit-workflows/github.ts";
import type {
  Advisory,
  FastPath,
  GitHubClient,
  GitHubEffect,
  Reachability,
  RepoRefs,
} from "#/presets/audit-workflows/github.ts";

import { listRefs } from "./refs.ts";
import { apiGet, decoded, isOk, unlessMissing } from "./rest.ts";
import type { Session } from "./rest.ts";
import type { Reply } from "./transport.ts";

/** Repository slug paired with a second lookup argument, used as a cache key. */
type Pair = readonly [string, string];

/** Effectful function from a key to a value, the shape cached by the client. */
type Lookup<Key, Value, Failure> = (key: Key) => Effect.Effect<Value, Failure>;

/**
 * Cache size with no practical limit, since one run looks up few repositories.
 * @hime5 fu4.client.cache-capacity
 */
const CAPACITY = Number.MAX_SAFE_INTEGER;

/**
 * Empty query string parameters for REST calls that take none.
 * @hime5 fu4.client.no-query
 */
const NO_QUERY = {};

/** Part of the repository response read for its default branch. */
const Repo = Schema.Struct({ default_branch: Schema.String });

/** Part of the git tag object response naming what the tag points at. */
const TagLookup = Schema.Struct({
  object: Schema.Struct({ sha: Schema.String, type: Schema.Literals(["commit", "tag"]) }),
});

/** Part of the compare response giving how the head relates to the base. */
const Comparison = Schema.Struct({
  status: Schema.Literals(["ahead", "behind", "diverged", "identical"]),
});

/** Security advisories listed for an action version. */
const Advisories = Schema.Array(Schema.Struct({ ghsa_id: Schema.String, severity: Schema.String }));

/** Branches and tags the web endpoint says contain a commit. */
const BranchCommits = Schema.Struct({
  branches: Schema.Array(Schema.Struct({ branch: Schema.String })),
  tags: Schema.Array(Schema.String),
});

/** Parses a tag object response body. */
const decodeTag = Schema.decodeEffect(Schema.fromJsonString(TagLookup));

/** Parses a compare response body. */
const decodeComparison = Schema.decodeEffect(Schema.fromJsonString(Comparison));

/** Reads the repository from a reply. */
const readRepo = decoded(Schema.decodeEffect(Schema.fromJsonString(Repo)));

/** Reads a tag object from a reply, or nothing when the tag is not found. */
const readTag = unlessMissing(decoded(decodeTag));

/** Reads a comparison from a reply, or nothing when the refs are not found. */
const readComparison = unlessMissing(decoded(decodeComparison));

/** Reads the advisories from a reply. */
const readAdvisories = decoded(Schema.decodeEffect(Schema.fromJsonString(Advisories)));

/** Reads the containing branches and tags from a web reply. */
const readBranchCommits = decoded(Schema.decodeEffect(Schema.fromJsonString(BranchCommits)));

/** Wraps a lookup in a cache so each key is fetched once per run. */
const cached = <Key, Value, Failure>(
  lookup: Lookup<Key, Value, Failure>,
): Effect.Effect<Lookup<Key, Value, Failure>> =>
  Effect.map(
    Cache.make({ lookup, capacity: CAPACITY }),
    (cache) =>
      (key: Key): Effect.Effect<Value, Failure> =>
        Cache.get(cache, key),
  );

/** Follows annotated tags until reaching the commit they point at. */
const peelWith =
  (session: Session) =>
  ([slug, sha]: Pair): GitHubEffect<string> => {
    const step = (current: string): GitHubEffect<string> =>
      apiGet(session)(`/repos/${slug}/git/tags/${current}`, NO_QUERY).pipe(
        Effect.flatMap(readTag),
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.succeed(current),
            onSome: ({ object }) => {
              if (object.type === "commit") {
                return Effect.succeed(object.sha);
              }
              return step(object.sha);
            },
          }),
        ),
      );
    return step(sha);
  };

/** Reads a branch-commits reply as absent, contained or unknown. */
const fastPathOf = (reply: Reply): Effect.Effect<FastPath> => {
  if (!isOk(reply)) {
    return Effect.succeed("unknown");
  }
  return readBranchCommits(reply).pipe(
    Effect.map((found): FastPath => {
      if (Arr.isReadonlyArrayEmpty(found.branches) && Arr.isReadonlyArrayEmpty(found.tags)) {
        return "absent";
      }
      return "contained";
    }),
    Effect.orElseSucceed((): FastPath => "unknown"),
  );
};

/**
 * Asks the web endpoint which branches contain a commit, giving up on that host after its first
 * failure.
 */
const branchCommitsWith = (session: Session): Lookup<Pair, FastPath, never> => {
  const blocked = new Set<string>();
  const { web } = session.endpoints;
  return ([slug, sha]) => {
    if (blocked.has(web)) {
      return Effect.succeed("unknown");
    }
    return session
      .transport({
        method: "GET",
        url: `${web}/${slug}/branch_commits/${sha}`,
        headers: { Accept: "application/json" },
        body: Option.none(),
      })
      .pipe(
        Effect.flatMap(fastPathOf),
        Effect.orElseSucceed((): FastPath => "unknown"),
        Effect.tap((found) =>
          Effect.sync(() => {
            if (found === "unknown") {
              blocked.add(web);
            }
          }),
        ),
      );
  };
};

/** Tells whether a comparison shows the head is already in the base. */
const isContained = (comparison: Option.Option<typeof Comparison.Type>): boolean =>
  Option.exists(comparison, ({ status }) => status === "behind" || status === "identical");

/** Tells whether a ref contains a commit by comparing them. */
const containsWith =
  (session: Session) =>
  ([slug, range]: Pair): GitHubEffect<boolean> =>
    apiGet(session)(`/repos/${slug}/compare/${range}`, NO_QUERY).pipe(
      Effect.flatMap(readComparison),
      Effect.map(isContained),
    );

/** Keeps the id and severity of an advisory. */
const advisoryOf = (advisory: (typeof Advisories.Type)[number]): Advisory => ({
  id: advisory.ghsa_id,
  severity: advisory.severity,
});

/** Lists the advisories that affect an action at a version. */
const advisoriesWith =
  (session: Session) =>
  ([slug, version]: Pair): GitHubEffect<readonly Advisory[]> =>
    apiGet(session)("/advisories", { ecosystem: "actions", affects: `${slug}@${version}` }).pipe(
      Effect.flatMap(readAdvisories),
      Effect.map(Arr.map(advisoryOf)),
    );

/** Error for a repository that does not exist or the token cannot read. */
const missing = (slug: string): GitHubError =>
  GitHubError.make({ message: `can't access ${slug}: missing or you have no access` });

/** Fetches a repository's metadata. */
const repoWith =
  (session: Session) =>
  (slug: string): GitHubEffect<typeof Repo.Type> =>
    apiGet(session)(`/repos/${slug}`, NO_QUERY).pipe(Effect.flatMap(readRepo));

/** Fails with the missing error when a repository's refs were not found. */
const present =
  (slug: string) =>
  (found: Option.Option<RepoRefs>): GitHubEffect<RepoRefs> =>
    Effect.fromOption(found).pipe(Effect.mapError(() => missing(slug)));

/** Builds the cached GitHub client the online audits query. */
export const makeClient = Effect.fn("fu4.github.client")(function* makeClient(
  session: Session,
  reachability: Reachability,
) {
  const refs = yield* cached(listRefs(session));
  const repo = yield* cached(repoWith(session));
  const peeled = yield* cached(peelWith(session));
  const branchCommits = yield* cached(branchCommitsWith(session));
  const contains = yield* cached(containsWith(session));
  const advisories = yield* cached(advisoriesWith(session));
  const client: GitHubClient = {
    refs: (slug) => Effect.flatMap(refs(slug), present(slug)),
    exists: (slug) => Effect.map(refs(slug), Option.isSome),
    defaultBranch: (slug) => Effect.map(repo(slug), (found) => found.default_branch),
    peeled: (slug) => (sha) => peeled([slug, sha]),
    branchCommits: (slug) => (sha) => branchCommits([slug, sha]),
    contains: (slug) => (base, head) => contains([slug, `${base}...${head}`]),
    advisories: (slug) => (version) => advisories([slug, version]),
    reachability,
  };
  return client;
});
