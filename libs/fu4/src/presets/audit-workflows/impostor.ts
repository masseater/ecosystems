import { Array as Arr, Effect, Schema, pipe } from "effect";

import type {
  FastPath,
  GitHubClient,
  GitHubEffect,
  RepoRefs,
} from "#/presets/audit-workflows/github.ts";

/** Outcome of a quick check on a commit: not in the repository, in it, or still undecided. */
type Determination = "impostor" | "genuine" | "unknown";

/** Base for the error used to stop the parallel containment checks at the first match. */
const taggedError = Schema.TaggedError;

class Found extends taggedError<Found, { readonly brand: unique symbol }>()("Found", {}) {}

/**
 * How many branch and tag comparisons run at once when looking for a commit.
 * @hime5 fu4.impostor.compare-concurrency
 */
const COMPARE_CONCURRENCY = { concurrency: 8 } as const;

/** Tells whether a commit is the head of one of the repository's tags or branches. */
const listed =
  (refs: RepoRefs) =>
  (sha: string): boolean =>
    pipe(
      [...refs.tags, ...refs.branches],
      Arr.some((ref) => ref.commit === sha),
    );

/** Turns the web endpoint's branch-commits answer into a determination. */
const fromFastPath = (found: FastPath): Determination => {
  if (found === "absent") {
    return "impostor";
  }
  if (found === "contained") {
    return "genuine";
  }
  return "unknown";
};

/** Decides a commit cheaply from the listed refs or the branch-commits endpoint. */
const fastPaths =
  (client: GitHubClient, slug: string, refs: RepoRefs) =>
  (sha: string): GitHubEffect<Determination> => {
    if (listed(refs)(sha)) {
      return Effect.succeed("genuine");
    }
    return Effect.map(client.branchCommits(slug)(sha), fromFastPath);
  };

/** Fails with the stop signal when a comparison found the commit. */
const stopIf = (found: boolean): Effect.Effect<void, Found> => {
  if (found) {
    return Effect.fail(Found.make({}));
  }
  return Effect.void;
};

/** Runs containment checks in parallel and tells whether any of them found the commit. */
const anyContains = (checks: readonly (() => GitHubEffect<boolean>)[]): GitHubEffect<boolean> =>
  Effect.forEach(checks, (each) => Effect.flatMap(each(), stopIf), COMPARE_CONCURRENCY).pipe(
    Effect.as(false),
    Effect.catchTag("Found", () => Effect.succeed(true)),
  );

/**
 * Compares the commit against the default branch and then every other branch and tag to see whether
 * any contains it.
 */
const slowPath =
  (client: GitHubClient, slug: string, refs: RepoRefs) =>
  (sha: string): GitHubEffect<boolean> => {
    const contains = (base: string) => (): GitHubEffect<boolean> =>
      client.contains(slug)(base, sha);
    return Effect.flatMap(client.defaultBranch(slug), (main) =>
      Effect.flatMap(contains(`refs/heads/${main}`)(), (found) => {
        if (found) {
          return Effect.succeed(true);
        }
        return anyContains([
          ...pipe(
            refs.branches,
            Arr.filter((branch) => branch.name !== main),
            Arr.map((branch) => contains(`refs/heads/${branch.name}`)),
          ),
          ...pipe(
            refs.tags,
            Arr.map((tag) => contains(`refs/tags/${tag.name}`)),
          ),
        ]);
      }),
    );
  };

/**
 * Reruns the quick check on the commit an annotated tag peels to, unless peeling changed nothing.
 */
const peeledFastPath =
  (quick: (sha: string) => GitHubEffect<Determination>, sha: string) =>
  (commit: string): GitHubEffect<Determination> => {
    if (commit === sha) {
      return Effect.succeed("unknown");
    }
    return quick(commit);
  };

/**
 * Decides whether a pinned commit is absent from the repository it claims to come from, trying
 * cheap checks before comparing refs.
 */
const determined = Effect.fn("fu4.zizmor.impostor")(function* determined(
  client: GitHubClient,
  slug: string,
  sha: string,
) {
  const refs = yield* client.refs(slug);
  const quick = fastPaths(client, slug, refs);
  const first = yield* quick(sha);
  if (first !== "unknown") {
    return first === "impostor";
  }
  const commit = yield* client.peeled(slug)(sha);
  const second = yield* peeledFastPath(quick, sha)(commit);
  if (second !== "unknown") {
    return second === "impostor";
  }
  return !(yield* slowPath(client, slug, refs)(commit));
});

/**
 * Records a commit as reachable so later runs skip the lookup, unless it was found to be an
 * impostor.
 */
const rememberUnless =
  (client: GitHubClient, slug: string, sha: string) =>
  (impostor: boolean): Effect.Effect<void> => {
    if (impostor) {
      return Effect.void;
    }
    return client.reachability.remember(slug)(sha);
  };

/**
 * Tells whether a pinned commit belongs to a fork rather than the action's repository, the impostor
 * commit attack.
 */
export const isImpostor =
  (client: GitHubClient) =>
  (slug: string) =>
  (sha: string): GitHubEffect<boolean> =>
    client.reachability
      .known(slug)(sha)
      .pipe(
        Effect.flatMap((reachable) => {
          if (reachable) {
            return Effect.succeed(false);
          }
          return determined(client, slug, sha).pipe(Effect.tap(rememberUnless(client, slug, sha)));
        }),
      );
