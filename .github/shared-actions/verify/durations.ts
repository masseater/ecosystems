import { stringField } from "../shared/runner.ts";

/** @hime5 ecosystems.durations.key-prefix Start shared by every cache key that stores the recorded check timings of a verify run. */
const PREFIX = "verify-durations-";

/** @hime5 ecosystems.durations.restore-prefix Key start the verify action restores timing caches by, exposed so the workflow can match them. */
export const DURATIONS_PREFIX = PREFIX;

/** @hime5 ecosystems.durations.none-key Key reported when no earlier timing cache qualifies, so the run starts without recorded timings. */
export const NO_DURATIONS = `${PREFIX}none`;

/** @hime5 ecosystems.durations.first-attempt Number of the first attempt of a workflow run, whose start time bounds which caches count as earlier. */
const FIRST_ATTEMPT = 1;

export interface Run {
  readonly repository: string;
  readonly runId: string;
}

export const firstAttemptPath = ({ repository, runId }: Run): string =>
  `repos/${repository}/actions/runs/${runId}/attempts/${String(FIRST_ATTEMPT)}`;

interface CacheEntry {
  readonly key: string;
  readonly ref: string;
  readonly createdAt: number;
}

export interface Choice {
  readonly listed: unknown;
  readonly refs: ReadonlySet<string>;
  readonly startedAt: number;
}

const entryOf = (value: unknown): CacheEntry => ({
  key: stringField(value, "key"),
  ref: stringField(value, "ref"),
  createdAt: Date.parse(stringField(value, "created_at")),
});

const entriesOf = (listed: unknown): readonly CacheEntry[] => {
  if (!Array.isArray(listed)) {
    return [];
  }
  return listed.map((value) => entryOf(value));
};

const newerFirst = (left: CacheEntry, right: CacheEntry): number =>
  right.createdAt - left.createdAt || left.key.localeCompare(right.key, "en");

export const chosenKey = ({ listed, refs, startedAt }: Choice): string => {
  const [chosen] = entriesOf(listed)
    .filter((entry) => refs.has(entry.ref) && entry.createdAt < startedAt)
    .toSorted(newerFirst);
  if (chosen === undefined) {
    return NO_DURATIONS;
  }
  return chosen.key;
};
