import { env, field, ghJson, optionalEnv, run } from "#shared/runner.ts";

/** @hime5 ecosystems.prune-caches.entry */
export interface Entry {
  readonly key: string;
}

/** @hime5 ecosystems.prune-caches.group */
export type Group = (prefix: string) => (entry: Entry) => string;

/** @hime5 ecosystems.prune-caches.key-separator */
const KEY_SEPARATOR = "-";

/** @hime5 ecosystems.prune-caches.run-fields */
const RUN_FIELDS = 2;

export const sameKind: Group = () => () => "";

export const sameRun: Group =
  (prefix) =>
  ({ key }) =>
    key.slice(prefix.length).split(KEY_SEPARATOR).slice(RUN_FIELDS).join(KEY_SEPARATOR);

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

/** @hime5 ecosystems.prune-caches.target */
interface Target {
  readonly token: string;
  readonly repository: string;
}

const cachesOf = ({ token, repository }: Target, query: string): readonly Cache[] => {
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

const remove = ({ token, repository }: Target, { id }: Cache): void => {
  run("gh", ["api", "-X", "DELETE", `repos/${repository}/actions/caches/${String(id)}`], {
    env: { GH_TOKEN: token },
  });
};

const megabytes = (bytes: number): string => `${String(Math.round(bytes / BYTES_PER_MEGABYTE))}MB`;

/** @hime5 ecosystems.prune-caches.kinds */
const KINDS: readonly Readonly<{ prefix: string; group: Group }>[] = [
  { prefix: "pnpm-store-", group: sameKind },
  { prefix: "vpa-tools-", group: sameKind },
  { prefix: "vite-task-", group: sameKind },
  { prefix: "msch-", group: sameRun },
  { prefix: "pnpm-metadata-", group: sameRun },
];

/** @hime5 ecosystems.prune-caches.retired */
const RETIRED: readonly string[] = ["vite-plus-", "mise-v1-", "oxlint-plugin-decision-"];

if (import.meta.main) {
  const target: Target = { token: env("GH_TOKEN"), repository: env("GITHUB_REPOSITORY") };
  const defaultRef = `refs/heads/${optionalEnv("DEFAULT_BRANCH") ?? "main"}`;
  for (const { prefix, group } of KINDS) {
    const onDefault = cachesOf(
      target,
      `ref=${defaultRef}&key=${encodeURIComponent(prefix)}&sort=created_at&direction=desc`,
    );
    for (const entry of staleOf(onDefault, group(prefix))) {
      remove(target, entry);
    }
  }

  for (const prefix of RETIRED) {
    for (const entry of cachesOf(
      target,
      `ref=${defaultRef}&key=${encodeURIComponent(prefix)}&sort=created_at&direction=desc`,
    )) {
      remove(target, entry);
    }
  }

  for (const entry of cachesOf(target, "").filter(({ ref }) => ref !== defaultRef)) {
    remove(target, entry);
  }

  const usage = ghJson([`repos/${target.repository}/actions/cache/usage`], target.token);

  const count = String(field(usage, "active_caches_count"));

  const size = megabytes(Number(field(usage, "active_caches_size_in_bytes")));
  console.log(`${count} caches, ${size}`);

  const largest = cachesOf(target, "sort=size_in_bytes&direction=desc").slice(FIRST, TOP_BY_SIZE);
  for (const { key, ref, sizeInBytes, lastAccessedAt } of largest) {
    console.log(`${megabytes(sizeInBytes)} ${ref} ${key} ${lastAccessedAt}`);
  }
}
