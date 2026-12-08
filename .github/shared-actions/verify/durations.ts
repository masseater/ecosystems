import { stringField } from "../shared/runner.ts";

/**
 * Start shared by every cache key that stores the recorded check timings of a verify run.
 * @hime5 ecosystems.durations.key-prefix
 */
const PREFIX = "verify-durations-";

/**
 * Key start the verify action restores timing caches by, exposed so the workflow can match them.
 * @hime5 ecosystems.durations.restore-prefix
 */
export const DURATIONS_PREFIX = PREFIX;

/**
 * Key reported when no earlier timing cache qualifies, so the run starts without recorded timings.
 * @hime5 ecosystems.durations.none-key
 */
export const NO_DURATIONS = `${PREFIX}none`;

/**
 * Number of the first attempt of a workflow run, whose start time bounds which caches count as
 * earlier.
 * @hime5 ecosystems.durations.first-attempt
 */
const FIRST_ATTEMPT = 1;

/** Identifies a workflow run in a repository, for looking up when it started. */
export interface Run {
  readonly repository: string;
  readonly runId: string;
}

/** GitHub API path of a run's first attempt, whose start is the cut-off for earlier caches. */
export const firstAttemptPath = ({ repository, runId }: Run): string =>
  `repos/${repository}/actions/runs/${runId}/attempts/${String(FIRST_ATTEMPT)}`;

/**
 * A listed Actions cache reduced to its key, the branch it was saved on and when it was created.
 */
interface CacheEntry {
  readonly key: string;
  readonly ref: string;
  readonly createdAt: number;
}

/**
 * Inputs for picking a timing cache: the listed caches, the branches to accept and the run start.
 */
export interface Choice {
  readonly listed: unknown;
  readonly refs: ReadonlySet<string>;
  readonly startedAt: number;
}

/** Reads one cache from the GitHub cache listing into its key, branch and creation time. */
const entryOf = (value: unknown): CacheEntry => ({
  key: stringField(value, "key"),
  ref: stringField(value, "ref"),
  createdAt: Date.parse(stringField(value, "created_at")),
});

/** Reads every cache from a GitHub cache listing, treating anything else as no caches. */
const entriesOf = (listed: unknown): readonly CacheEntry[] => {
  if (!Array.isArray(listed)) {
    return [];
  }
  return listed.map((value) => entryOf(value));
};

/** Orders caches from most recently created, breaking ties by key so the pick is stable. */
const newerFirst = (left: CacheEntry, right: CacheEntry): number =>
  right.createdAt - left.createdAt || left.key.localeCompare(right.key, "en");

/**
 * Picks the newest timing cache saved on an accepted branch before the run began, or the empty
 * marker when none exists.
 */
export const chosenKey = ({ listed, refs, startedAt }: Choice): string => {
  const [chosen] = entriesOf(listed)
    .filter((entry) => refs.has(entry.ref) && entry.createdAt < startedAt)
    .toSorted(newerFirst);
  if (chosen === undefined) {
    return NO_DURATIONS;
  }
  return chosen.key;
};
