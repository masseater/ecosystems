import { env, field, ghJson, optionalEnv, run } from "../shared/runner.ts";
import { sameKind, sameRun, staleOf } from "./stale-caches.ts";
import type { Entry } from "./stale-caches.ts";

/**
 * GitHub token used to list and delete Actions caches.
 * @hime5 ecosystems.prune-caches.token
 */
const token = env("GH_TOKEN");

/**
 * Owner and name of the repository whose caches are pruned.
 * @hime5 ecosystems.prune-caches.repository
 */
const repository = env("GITHUB_REPOSITORY");

/**
 * Git ref of the default branch, whose caches are kept while caches of other refs are deleted.
 * @hime5 ecosystems.prune-caches.default-ref
 */
const defaultRef = `refs/heads/${optionalEnv("DEFAULT_BRANCH") ?? "main"}`;

/**
 * Most caches the API returns in one listing.
 * @hime5 ecosystems.prune-caches.per-page
 */
const PER_PAGE = 100;

/**
 * Start of the slice that keeps the biggest caches for the report.
 * @hime5 ecosystems.prune-caches.first
 */
const FIRST = 0;

/**
 * How many of the biggest caches are printed after pruning.
 * @hime5 ecosystems.prune-caches.top-by-size
 */
const TOP_BY_SIZE = 20;

/**
 * Divisor turning byte sizes into the megabytes shown in the log.
 * @hime5 ecosystems.prune-caches.bytes-per-megabyte
 */
const BYTES_PER_MEGABYTE = 1_048_576;

/** An Actions cache entry as the pruning reads it, with its ref, size and last access. */
interface Cache extends Entry {
  readonly id: number;
  readonly ref: string;
  readonly sizeInBytes: number;
  readonly lastAccessedAt: string;
}

/** Lists Actions caches matching a query string of the caches API. */
const cachesOf = (query: string): readonly Cache[] => {
  const parameters = [query, `per_page=${String(PER_PAGE)}`].filter(
    (parameter) => parameter !== "",
  );
  const body = ghJson([`repos/${repository}/actions/caches?${parameters.join("&")}`], token);
  const entries = field(body, "actions_caches");
  if (!Array.isArray(entries)) {
    throw new TypeError("actions_caches is not an array");
  }
  return entries.map((entry: unknown) => ({
    id: Number(field(entry, "id")),
    key: String(field(entry, "key")),
    ref: String(field(entry, "ref")),
    sizeInBytes: Number(field(entry, "size_in_bytes")),
    lastAccessedAt: String(field(entry, "last_accessed_at")),
  }));
};

/** Deletes an Actions cache through the API. */
const remove = ({ id }: Cache): void => {
  run("gh", ["api", "-X", "DELETE", `repos/${repository}/actions/caches/${String(id)}`], {
    env: { GH_TOKEN: token },
  });
};

/** Formats a byte count as rounded megabytes for the log. */
const megabytes = (bytes: number): string => `${String(Math.round(bytes / BYTES_PER_MEGABYTE))}MB`;

/**
 * Cache key prefixes on the default branch, each with the grouping that decides which older entries
 * are stale.
 * @hime5 ecosystems.prune-caches.kinds
 */
const KINDS: readonly Readonly<{ prefix: string; group: (entry: Entry) => string }>[] = [
  { prefix: "pnpm-store-", group: sameKind },
  { prefix: "vpa-tools-", group: sameKind },
  { prefix: "vite-task-", group: sameKind },
  { prefix: "oxlint-plugin-decision-", group: sameKind },
  { prefix: "msch-", group: sameRun },
  { prefix: "pnpm-metadata-", group: sameRun },
];

/**
 * Key prefixes of caches no workflow writes any more, deleted outright.
 * @hime5 ecosystems.prune-caches.retired
 */
const RETIRED: readonly string[] = ["vite-plus-", "mise-v1-"];

for (const { prefix, group } of KINDS) {
  const onDefault = cachesOf(
    `ref=${defaultRef}&key=${encodeURIComponent(prefix)}&sort=created_at&direction=desc`,
  );
  for (const entry of staleOf(onDefault, group)) {
    remove(entry);
  }
}

for (const prefix of RETIRED) {
  for (const entry of cachesOf(
    `ref=${defaultRef}&key=${encodeURIComponent(prefix)}&sort=created_at&direction=desc`,
  )) {
    remove(entry);
  }
}

for (const entry of cachesOf("").filter(({ ref }) => ref !== defaultRef)) {
  remove(entry);
}

/**
 * Cache usage of the repository after pruning.
 * @hime5 ecosystems.prune-caches.usage
 */
const usage = ghJson([`repos/${repository}/actions/cache/usage`], token);

/**
 * Number of caches left, for the log.
 * @hime5 ecosystems.prune-caches.count
 */
const count = String(field(usage, "active_caches_count"));

/**
 * Total size of the caches left, for the log.
 * @hime5 ecosystems.prune-caches.size
 */
const size = megabytes(Number(field(usage, "active_caches_size_in_bytes")));
console.log(`${count} caches, ${size}`);

/**
 * Biggest caches left, printed so their growth can be spotted.
 * @hime5 ecosystems.prune-caches.largest
 */
const largest = cachesOf("sort=size_in_bytes&direction=desc").slice(FIRST, TOP_BY_SIZE);
for (const { key, ref, sizeInBytes, lastAccessedAt } of largest) {
  console.log(`${megabytes(sizeInBytes)} ${ref} ${key} ${lastAccessedAt}`);
}
