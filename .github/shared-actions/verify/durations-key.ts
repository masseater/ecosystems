import { appendTo, env, field, ghJson, optionalEnv, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.durations-key.key-prefix */
const PREFIX = "verify-durations-";

/** @hime5 ecosystems.durations-key.restore-prefix */
export const DURATIONS_PREFIX = PREFIX;

/** @hime5 ecosystems.durations-key.none-key */
export const NO_DURATIONS = `${PREFIX}none`;

/** @hime5 ecosystems.durations-key.first-attempt */
const FIRST_ATTEMPT = 1;

/** @hime5 ecosystems.durations-key.run */
export interface Run {
  readonly repository: string;
  readonly runId: string;
}

export const firstAttemptPath = ({ repository, runId }: Run): string =>
  `repos/${repository}/actions/runs/${runId}/attempts/${String(FIRST_ATTEMPT)}`;

/** @hime5 ecosystems.durations-key.cache-entry */
interface CacheEntry {
  readonly key: string;
  readonly ref: string;
  readonly createdAt: number;
}

/** @hime5 ecosystems.durations-key.choice */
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

if (import.meta.main) {
  const token = env("GH_TOKEN");

  const repository = env("GITHUB_REPOSITORY");

  const attempt = ghJson([firstAttemptPath({ repository, runId: env("GITHUB_RUN_ID") })], token);

  const listed = field(
    ghJson(
      [
        "-X",
        "GET",
        `repos/${repository}/actions/caches`,
        "-f",
        `key=${DURATIONS_PREFIX}`,
        "-f",
        "sort=created_at",
        "-f",
        "direction=desc",
        "-f",
        "per_page=100",
      ],
      token,
    ),
    "actions_caches",
  );

  const base = optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH");

  const key = chosenKey({
    listed,
    refs: new Set([env("GITHUB_REF"), `refs/heads/${base}`]),
    startedAt: Date.parse(stringField(attempt, "run_started_at")),
  });
  console.log(
    `every shard of this run splits by ${key}, the newest durations saved before its first attempt started`,
  );
  appendTo("GITHUB_OUTPUT", { key });
}
