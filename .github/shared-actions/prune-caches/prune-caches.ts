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

/** @hime5 ecosystems.prune-caches.key-separator */
const KEY_SEPARATOR = "-";

/** @hime5 ecosystems.prune-caches.object-separator */
const OBJECT_SEPARATOR = "/";

/** @hime5 ecosystems.prune-caches.run-id */
const RUN_ID = /^\d{7,}$/u;

/** @hime5 ecosystems.prune-caches.attempt */
const ATTEMPT = /^[1-9]\d*$/u;

/** @hime5 ecosystems.prune-caches.content-hash */
const CONTENT_HASH = /^(?=.*\d)[\da-f]{7,}$/u;

/** @hime5 ecosystems.prune-caches.version */
const VERSION = /^(?:v\d+|v?\d+(?:\.\d+)+)$/u;

/** @hime5 ecosystems.prune-caches.max-removals */
export const MAX_REMOVALS = 200;

/** @hime5 ecosystems.prune-caches.max-bytes */
export const MAX_BYTES = 9_000_000_000;

/** @hime5 ecosystems.prune-caches.initial-bytes */
const INITIAL_BYTES = 0;

/** @hime5 ecosystems.prune-caches.no-excess */
const NO_EXCESS = 0;

/** @hime5 ecosystems.prune-caches.start */
const START = 0;

/** @hime5 ecosystems.prune-caches.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 ecosystems.prune-caches.step */
const STEP = 1;

const namesGeneration = (part: string, before: string): boolean =>
  RUN_ID.test(part) ||
  CONTENT_HASH.test(part) ||
  VERSION.test(part) ||
  (RUN_ID.test(before) && ATTEMPT.test(part));

export const seriesOf = (key: string): string => {
  const parts = key.split(KEY_SEPARATOR);
  return parts
    .filter((part, index) => !namesGeneration(part, parts[index - STEP] ?? ""))
    .join(KEY_SEPARATOR);
};

const bytesOf = (caches: readonly Cache[]): number => {
  let bytes = INITIAL_BYTES;
  for (const { sizeInBytes } of caches) {
    bytes += sizeInBytes;
  }
  return bytes;
};

const isReplaced = (newestFirst: readonly Cache[]): ((cache: Cache) => boolean) => {
  const newest = new Map(newestFirst.toReversed().map((cache) => [seriesOf(cache.key), cache]));
  return (cache) =>
    !cache.key.includes(OBJECT_SEPARATOR) && newest.get(seriesOf(cache.key)) !== cache;
};

const overLimit = (caches: readonly Cache[]): readonly Cache[] => {
  let excess = bytesOf(caches) - MAX_BYTES;
  return caches
    .toSorted((one, other) => Date.parse(one.lastAccessedAt) - Date.parse(other.lastAccessedAt))
    .filter(({ sizeInBytes }) => {
      const isOver = excess > NO_EXCESS;
      excess -= sizeInBytes;
      return isOver;
    });
};

export const staleOf = (caches: readonly Cache[], defaultRef: string): readonly Cache[] => {
  const onDefault = caches
    .filter(({ ref }) => ref === defaultRef)
    .toSorted((one, other) => Date.parse(other.createdAt) - Date.parse(one.createdAt));
  const replaced = new Set(onDefault.filter(isReplaced(onDefault)));
  const outdated = caches
    .filter((cache) => cache.ref !== defaultRef || replaced.has(cache))
    .toSorted((one, other) => other.sizeInBytes - one.sizeInBytes);
  const current = onDefault.filter((cache) => !replaced.has(cache));
  return [...outdated, ...overLimit(current)].slice(START, MAX_REMOVALS);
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

const megabytes = (caches: readonly Cache[]): string =>
  `${String(Math.round(bytesOf(caches) / BYTES_PER_MEGABYTE))}MB`;

const summary = (caches: readonly Cache[]): string =>
  `${String(caches.length)} caches, ${megabytes(caches)}`;

const removed = (route: string, token: string, { id }: Cache): boolean => {
  try {
    run("gh", ["api", "-X", "DELETE", `${route}/${String(id)}`], { env: { GH_TOKEN: token } });
    return true;
  } catch (error) {
    console.log(String(error));
    return false;
  }
};

const stillListed = (
  refused: readonly Cache[],
  listed: () => readonly Cache[],
): readonly Cache[] => {
  if (refused.length === EMPTY_LENGTH) {
    return [];
  }
  const ids = new Set(listed().map(({ id }) => id));
  return refused.filter(({ id }) => ids.has(id));
};

if (import.meta.main) {
  const token = env("GH_TOKEN");
  const route = `repos/${env("GITHUB_REPOSITORY")}/actions/caches`;
  const defaultRef = `refs/heads/${optionalEnv("DEFAULT_BRANCH") ?? "main"}`;
  const listed = (): readonly Cache[] =>
    cachesIn(ghJson(["--paginate", "--slurp", `${route}?per_page=100`], token));
  const caches = listed();
  const stale = staleOf(caches, defaultRef);
  const left = stillListed(
    stale.filter((cache) => !removed(route, token, cache)),
    listed,
  );
  const gone = new Set(stale.filter((cache) => !left.includes(cache)));
  const kept = caches.filter((cache) => !gone.has(cache));
  console.log(`${summary(kept)}, after removing ${summary([...gone])}`);
  const largestFirst = kept.toSorted((one, other) => other.sizeInBytes - one.sizeInBytes);
  for (const cache of largestFirst.slice(START, TOP_BY_SIZE)) {
    console.log(`${megabytes([cache])} ${cache.ref} ${cache.key} ${cache.lastAccessedAt}`);
  }
  if (left.length > EMPTY_LENGTH) {
    console.log(
      `::error::GitHub did not delete ${summary(left)}: ${left.map(({ key }) => key).join(", ")}`,
    );
    process.exitCode = EXIT_FAILURE;
  }
}
