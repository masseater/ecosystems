/** @hime5 ecosystems.stale-caches.entry */
export interface Entry {
  readonly key: string;
}

/** @hime5 ecosystems.stale-caches.run-and-attempt */
const RUN_AND_ATTEMPT = /-\d{6,}(?:-\d+)?/gu;

export const sameKind = (): string => "";

export const sameRun = ({ key }: Entry): string => key.replaceAll(RUN_AND_ATTEMPT, "");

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
