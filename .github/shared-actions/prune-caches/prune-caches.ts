import { EXIT_FAILURE, env, field, ghJson, optionalEnv, run, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.prune-caches.cache */
export interface Cache {
  readonly id: number;
  readonly key: string;
  readonly ref: string;
  readonly sizeInBytes: number;
  readonly createdAt: string;
  readonly lastAccessedAt: string;
}

/** @hime5 ecosystems.prune-caches.kind */
interface Kind {
  readonly prefix: string;
  readonly groupOf: (fields: readonly string[]) => string;
  readonly savedByEveryRun: boolean;
}

/** @hime5 ecosystems.prune-caches.key-separator */
const KEY_SEPARATOR = "-";

/** @hime5 ecosystems.prune-caches.one-group */
const ONE_GROUP = "";

const together = (): string => ONE_GROUP;

const byPlatform = ([system = "", architecture = ""]: readonly string[]): string =>
  [system, architecture].join(KEY_SEPARATOR);

const byShard = ([shard = "", of = "", shards = ""]: readonly string[]): string => {
  if (of !== "of") {
    return ONE_GROUP;
  }
  return [shard, of, shards].join(KEY_SEPARATOR);
};

/** @hime5 ecosystems.prune-caches.kinds */
const KINDS: readonly Kind[] = [
  { prefix: "pnpm-store-", groupOf: byPlatform, savedByEveryRun: false },
  { prefix: "vpa-tools-", groupOf: byPlatform, savedByEveryRun: false },
  { prefix: "pnpm-metadata-", groupOf: together, savedByEveryRun: false },
  { prefix: "vite-task-", groupOf: byPlatform, savedByEveryRun: true },
  { prefix: "msch-", groupOf: byShard, savedByEveryRun: true },
];

/** @hime5 ecosystems.prune-caches.retired */
const RETIRED: readonly string[] = ["vite-plus-", "mise-v1-", "oxlint-plugin-decision-"];

/** @hime5 ecosystems.prune-caches.abandoned-after */
const ABANDONED_AFTER = 604_800_000;

/** @hime5 ecosystems.prune-caches.max-removals */
export const MAX_REMOVALS = 200;

/** @hime5 ecosystems.prune-caches.none */
const NONE = 0;

const staleOfKind = (
  newestFirst: readonly Cache[],
  { prefix, groupOf, savedByEveryRun }: Kind,
  now: number,
): readonly Cache[] => {
  const seen = new Set<string>();
  return newestFirst
    .filter(({ key }) => key.startsWith(prefix))
    .filter(({ key, createdAt }) => {
      const group = groupOf(key.slice(prefix.length).split(KEY_SEPARATOR));
      const replaced = seen.has(group);
      seen.add(group);
      return replaced || (savedByEveryRun && now - Date.parse(createdAt) > ABANDONED_AFTER);
    });
};

export const staleOf = (caches: readonly Cache[], defaultRef: string): readonly Cache[] => {
  const [latestUse = ""] = caches
    .map(({ lastAccessedAt }) => lastAccessedAt)
    .toSorted()
    .toReversed();
  const newestFirst = caches.toSorted(
    (one, other) => Date.parse(other.createdAt) - Date.parse(one.createdAt),
  );
  const onDefault = newestFirst.filter(({ ref }) => ref === defaultRef);
  return [
    ...newestFirst.filter(({ ref }) => ref !== defaultRef),
    ...onDefault.filter(({ key }) => RETIRED.some((prefix) => key.startsWith(prefix))),
    ...KINDS.flatMap((kind) => staleOfKind(onDefault, kind, Date.parse(latestUse))),
  ]
    .toSorted((one, other) => other.sizeInBytes - one.sizeInBytes)
    .slice(NONE, MAX_REMOVALS);
};

export const cachesIn = (pages: unknown): readonly Cache[] => {
  if (!Array.isArray(pages)) {
    throw new TypeError("the pages of caches are not an array");
  }
  const listed = pages
    .flatMap((page: unknown) => field(page, "actions_caches"))
    .map((entry: unknown) => ({
      id: Number(field(entry, "id")),
      key: stringField(entry, "key"),
      ref: stringField(entry, "ref"),
      sizeInBytes: Number(field(entry, "size_in_bytes")),
      createdAt: stringField(entry, "created_at"),
      lastAccessedAt: stringField(entry, "last_accessed_at"),
    }));
  return [...new Map(listed.map((cache) => [cache.id, cache])).values()];
};

/** @hime5 ecosystems.prune-caches.top-by-size */
const TOP_BY_SIZE = 20;

/** @hime5 ecosystems.prune-caches.bytes-per-megabyte */
const BYTES_PER_MEGABYTE = 1_048_576;

const megabytes = (caches: readonly Cache[]): string => {
  let bytes = NONE;
  for (const { sizeInBytes } of caches) {
    bytes += sizeInBytes;
  }
  return `${String(Math.round(bytes / BYTES_PER_MEGABYTE))}MB`;
};

const summary = (caches: readonly Cache[]): string =>
  `${String(caches.length)} caches, ${megabytes(caches)}`;

const removed = (route: string, token: string, { id, key }: Cache): boolean => {
  try {
    run("gh", ["api", "-X", "DELETE", `${route}/${String(id)}`], { env: { GH_TOKEN: token } });
    return true;
  } catch (error) {
    console.log(`::warning::${key} stays for the next run: ${String(error)}`);
    return false;
  }
};

if (import.meta.main) {
  const token = env("GH_TOKEN");
  const route = `repos/${env("GITHUB_REPOSITORY")}/actions/caches`;
  const defaultRef = `refs/heads/${optionalEnv("DEFAULT_BRANCH") ?? "main"}`;
  const caches = cachesIn(ghJson(["--paginate", "--slurp", `${route}?per_page=100`], token));
  const stale = staleOf(caches, defaultRef);
  const gone = new Set(stale.filter((cache) => removed(route, token, cache)));
  const kept = caches.filter((cache) => !gone.has(cache));
  console.log(`${summary(kept)}, after removing ${summary([...gone])}`);
  const largestFirst = kept.toSorted((one, other) => other.sizeInBytes - one.sizeInBytes);
  for (const cache of largestFirst.slice(NONE, TOP_BY_SIZE)) {
    console.log(`${megabytes([cache])} ${cache.ref} ${cache.key} ${cache.lastAccessedAt}`);
  }
  if (stale.length > NONE && gone.size === NONE) {
    process.exitCode = EXIT_FAILURE;
  }
}
