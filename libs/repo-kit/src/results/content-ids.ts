import { Array as Arr, Clock, Effect, Option, Record as Rec, Schema, pipe } from "effect";

import { cacheDirectoryOf, RepositoryFiles } from "#/repository-files.ts";
import type { FileStamp } from "#/repository-files.ts";

/** @hime5 repo-kit.content-ids.tool-directory */
const TOOL_DIRECTORY = "repo-kit";

/** @hime5 repo-kit.content-ids.stamps-file */
const STAMPS_FILE = "stamps.json";

/** @hime5 repo-kit.content-ids.missing-id */
export const MISSING_ID = "missing";

/** @hime5 repo-kit.content-ids.racy-milliseconds */
const RACY_MILLISECONDS = 2000;

/** @hime5 repo-kit.content-ids.stamp-separator */
const STAMP_SEPARATOR = ":";

/** @hime5 repo-kit.content-ids.stamp-concurrency */
const STAMP_CONCURRENCY = 64;

/** @hime5 repo-kit.content-ids.stamps-json */
const StampsJson = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Tuple([Schema.String, Schema.String])),
);

/** @hime5 repo-kit.content-ids.content-id */
export interface ContentId {
  readonly id: string;
  readonly modified: number;
}

/** @hime5 repo-kit.content-ids.stamped-id */
interface StampedId {
  readonly path: string;
  readonly stamp: string;
  readonly content: ContentId;
  readonly settled: boolean;
}

/** @hime5 repo-kit.content-ids.missing-content */
const MISSING_CONTENT: ContentId = { id: MISSING_ID, modified: 0 };

const stampKeyOf = (stamp: FileStamp): string =>
  pipe([String(stamp.modified), String(stamp.size), stamp.inode], Arr.join(STAMP_SEPARATOR));

const stampsFileOf = (files: RepositoryFiles["Service"], root: string): string =>
  files.join(root, ...cacheDirectoryOf(TOOL_DIRECTORY), STAMPS_FILE);

const storedStamps = (
  root: string,
): Effect.Effect<Readonly<Record<string, readonly [string, string]>>, never, RepositoryFiles> =>
  Effect.gen(function* readStamps() {
    const files = yield* RepositoryFiles;
    const text = yield* files.readFile(stampsFileOf(files, root));
    return pipe(
      text,
      Option.flatMap(Schema.decodeUnknownOption(StampsJson)),
      Option.getOrElse(() => ({})),
    );
  });

const hashedContent = (
  path: string,
  stamp: FileStamp,
): Effect.Effect<ContentId, never, RepositoryFiles> =>
  Effect.gen(function* hashContent() {
    const files = yield* RepositoryFiles;
    const hashed = yield* files.hashFile(path);
    return { id: Option.getOrElse(hashed, () => MISSING_ID), modified: stamp.modified };
  });

const stampedIdOf =
  (stored: Readonly<Record<string, readonly [string, string]>>, now: number) =>
  (path: string): Effect.Effect<StampedId, never, RepositoryFiles> =>
    Effect.gen(function* stampedId() {
      const files = yield* RepositoryFiles;
      const stamp = yield* files.stamp(path);
      if (Option.isNone(stamp)) {
        return { path, stamp: MISSING_ID, content: MISSING_CONTENT, settled: false };
      }
      const key = stampKeyOf(stamp.value);
      const known = pipe(
        Rec.get(stored, path),
        Option.filter(([held]) => held === key),
      );
      const content = yield* Option.match(known, {
        onSome: ([, id]) => Effect.succeed({ id, modified: stamp.value.modified }),
        onNone: () => hashedContent(path, stamp.value),
      });
      return { path, stamp: key, content, settled: now - stamp.value.modified > RACY_MILLISECONDS };
    });

const settledOf = (stamped: readonly StampedId[]): readonly StampedId[] =>
  pipe(
    stamped,
    Arr.filter((entry) => entry.settled),
  );

const entryOf = (entry: StampedId): readonly [string, readonly [string, string]] => [
  entry.path,
  [entry.stamp, entry.content.id],
];

const isStale =
  (stored: Readonly<Record<string, readonly [string, string]>>) =>
  (entry: StampedId): boolean =>
    !Option.exists(Rec.get(stored, entry.path), ([held]) => held === entry.stamp);

const keptStamps = (
  root: string,
  stored: Readonly<Record<string, readonly [string, string]>>,
  stamped: readonly StampedId[],
): Effect.Effect<void, never, RepositoryFiles> =>
  Effect.gen(function* keepStamps() {
    const files = yield* RepositoryFiles;
    const settled = settledOf(stamped);
    if (!pipe(settled, Arr.some(isStale(stored)))) {
      return;
    }
    const kept = { ...stored, ...Rec.fromEntries(pipe(settled, Arr.map(entryOf))) };
    const text = yield* Schema.encodeEffect(StampsJson)(kept).pipe(Effect.orDie);
    yield* files.writeFile(stampsFileOf(files, root), text);
  });

export const contentIdsOf = (
  root: string,
  paths: readonly string[],
): Effect.Effect<ReadonlyMap<string, ContentId>, never, RepositoryFiles> =>
  Effect.gen(function* contentIds() {
    const stored = yield* storedStamps(root);
    const now = yield* Clock.currentTimeMillis;
    const stamped = yield* Effect.forEach(new Set(paths), stampedIdOf(stored, now), {
      concurrency: STAMP_CONCURRENCY,
    });
    yield* keptStamps(root, stored, stamped);
    return new Map(
      pipe(
        stamped,
        Arr.map((entry) => [entry.path, entry.content] as const),
      ),
    );
  });
