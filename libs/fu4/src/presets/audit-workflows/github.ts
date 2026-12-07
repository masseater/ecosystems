import { Schema } from "effect";
import type { Effect } from "effect";

/**
 * Alias of the Effect tagged error constructor, used to declare the error raised by GitHub lookups.
 */
const taggedError = Schema.TaggedError;

export class GitHubError extends taggedError<GitHubError, { readonly brand: unique symbol }>()(
  "GitHubError",
  { message: Schema.String },
) {}

/** A branch or tag of a repository and the commit it points at. */
export interface NamedRef {
  readonly name: string;
  readonly commit: string;
}

/**
 * All branches and tags of a repository, used to resolve and check the refs that uses clauses pin.
 */
export interface RepoRefs {
  readonly branches: readonly NamedRef[];
  readonly tags: readonly NamedRef[];
}

/** A ref that a uses clause names, known to be a branch or a tag. */
export interface ResolvedRef extends NamedRef {
  readonly kind: "branch" | "tag";
}

/** A security advisory reported for a version of an action, identified and rated. */
export interface Advisory {
  readonly id: string;
  readonly severity: string;
}

/** Result of a GitHub lookup, which can fail with the GitHub error. */
export type GitHubEffect<Value> = Effect.Effect<Value, GitHubError>;

/**
 * Answer of the cheap check whether a commit is on a branch: on it, not on it, or not decidable
 * without a full lookup.
 */
export type FastPath = "contained" | "absent" | "unknown";

/**
 * Cache of commits already known to belong to a repository, so repeated pins are not looked up
 * again.
 */
export interface Reachability {
  readonly known: (slug: string) => (commit: string) => Effect.Effect<boolean>;
  readonly remember: (slug: string) => (commit: string) => Effect.Effect<void>;
}

/**
 * GitHub operations the audit rules need, injected so rules can run against the real API or a fake
 * in tests.
 */
export interface GitHubClient {
  readonly refs: (slug: string) => GitHubEffect<RepoRefs>;
  readonly exists: (slug: string) => GitHubEffect<boolean>;
  readonly defaultBranch: (slug: string) => GitHubEffect<string>;
  readonly peeled: (slug: string) => (sha: string) => GitHubEffect<string>;
  readonly branchCommits: (slug: string) => (sha: string) => Effect.Effect<FastPath>;
  readonly contains: (slug: string) => (base: string, head: string) => GitHubEffect<boolean>;
  readonly advisories: (slug: string) => (version: string) => GitHubEffect<readonly Advisory[]>;
  readonly reachability: Reachability;
}
