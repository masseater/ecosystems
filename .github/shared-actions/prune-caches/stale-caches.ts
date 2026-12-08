/** A GitHub Actions cache as far as pruning needs it, identified by its key. */
export interface Entry {
  readonly key: string;
}

/**
 * Matches the run id and attempt number in a cache key, so caches from different runs of the same
 * job compare equal.
 * @hime5 ecosystems.stale-caches.run-and-attempt
 */
const RUN_AND_ATTEMPT = /-\d{6,}(?:-\d+)?/gu;

/** Grouping that puts every cache in one group, so only the newest cache survives. */
export const sameKind = (): string => "";

/**
 * Grouping by cache key with the run and attempt removed, so the newest cache of each job survives.
 */
export const sameRun = ({ key }: Entry): string => key.replaceAll(RUN_AND_ATTEMPT, "");

/**
 * Picks the caches to delete: every cache after the newest one of its group, given caches sorted
 * newest first.
 */
export const staleOf = <Item extends Entry>(
  newestFirst: readonly Item[],
  group: (entry: Item) => string,
): readonly Item[] => {
  const seen = new Set<string>();
  return newestFirst.filter((entry) => {
    const kind = group(entry);
    if (seen.has(kind)) {
      return true;
    }
    seen.add(kind);
    return false;
  });
};
