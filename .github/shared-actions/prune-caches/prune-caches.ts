import { env, field, ghJson, optionalEnv, run } from "../shared/runner.ts";
import { sameKind, sameRun, staleOf } from "./stale-caches.ts";
import type { Entry } from "./stale-caches.ts";

/** @hime5 ecosystems.prune-caches.token */
const token = env("GH_TOKEN");

/** @hime5 ecosystems.prune-caches.repository */
const repository = env("GITHUB_REPOSITORY");

/** @hime5 ecosystems.prune-caches.default-ref */
const defaultRef = `refs/heads/${optionalEnv("DEFAULT_BRANCH") ?? "main"}`;

/** @hime5 ecosystems.prune-caches.per-page */
const PER_PAGE = 100;

/** @hime5 ecosystems.prune-caches.first */
const FIRST = 0;

/** @hime5 ecosystems.prune-caches.top-by-size */
const TOP_BY_SIZE = 20;

/** @hime5 ecosystems.prune-caches.bytes-per-megabyte */
const BYTES_PER_MEGABYTE = 1_048_576;

/** @hime5 ecosystems.prune-caches.cache */
interface Cache extends Entry {
  readonly id: number;
  readonly ref: string;
  readonly sizeInBytes: number;
  readonly lastAccessedAt: string;
}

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

const remove = ({ id }: Cache): void => {
  run("gh", ["api", "-X", "DELETE", `repos/${repository}/actions/caches/${String(id)}`], {
    env: { GH_TOKEN: token },
  });
};

const megabytes = (bytes: number): string => `${String(Math.round(bytes / BYTES_PER_MEGABYTE))}MB`;

/** @hime5 ecosystems.prune-caches.kinds */
const KINDS: readonly Readonly<{ prefix: string; group: (entry: Entry) => string }>[] = [
  { prefix: "pnpm-store-", group: sameKind },
  { prefix: "vpa-tools-", group: sameKind },
  { prefix: "vite-task-", group: sameKind },
  { prefix: "oxlint-plugin-decision-", group: sameKind },
  { prefix: "msch-", group: sameRun },
  { prefix: "pnpm-metadata-", group: sameRun },
];

/** @hime5 ecosystems.prune-caches.retired */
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

/** @hime5 ecosystems.prune-caches.usage */
const usage = ghJson([`repos/${repository}/actions/cache/usage`], token);

/** @hime5 ecosystems.prune-caches.count */
const count = String(field(usage, "active_caches_count"));

/** @hime5 ecosystems.prune-caches.size */
const size = megabytes(Number(field(usage, "active_caches_size_in_bytes")));
console.log(`${count} caches, ${size}`);

/** @hime5 ecosystems.prune-caches.largest */
const largest = cachesOf("sort=size_in_bytes&direction=desc").slice(FIRST, TOP_BY_SIZE);
for (const { key, ref, sizeInBytes, lastAccessedAt } of largest) {
  console.log(`${megabytes(sizeInBytes)} ${ref} ${key} ${lastAccessedAt}`);
}
