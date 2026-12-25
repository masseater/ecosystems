import { Array as Arr, Effect, FileSystem, Option, Path, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { skillDocumentsIn } from "#/skill/index.ts";

import { snapshotUrlOf, unarchivedUrlsIn, withSnapshots } from "./rewrite.ts";

/** @hime5 mdlct.archive-links.one-at-a-time */
const ONE_AT_A_TIME = 1;

/** @hime5 mdlct.archive-links.read-concurrency */
const READ_CONCURRENCY = 16;

/** @hime5 mdlct.archive-links.utf-8 */
const UTF_8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/**
 * @hime5 mdlct.archive-links.archived
 * @internal
 */
export interface Archived {
  readonly url: string;
  readonly timestamp: Option.Option<string>;
}

/**
 * @hime5 mdlct.archive-links.snapshot-of
 * @internal
 */
export type SnapshotOf = (
  url: string,
) => Effect.Effect<Option.Option<string>, never, HttpClient.HttpClient>;

const readText = Effect.fn(function* readText(file: string) {
  const fs = yield* FileSystem.FileSystem;
  const bytes = yield* fs.readFile(file).pipe(
    Effect.asSome,
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
  );
  return pipe(
    bytes,
    Option.flatMap(Option.liftThrowable((read: Uint8Array) => UTF_8.decode(read))),
  );
});

const rewrite = Effect.fn(function* rewrite(file: string, timestamps: ReadonlyMap<string, string>) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* readText(file);
  const changed = pipe(
    text,
    Option.map((current) => withSnapshots(current, timestamps)),
    Option.filter((next) => !Option.contains(text, next)),
  );
  yield* Option.match(changed, {
    onNone: () => Effect.void,
    onSome: (next) => fs.writeFileString(file, next),
  });
});

/** @internal */
export const archiveRepository = Effect.fn(function* archiveRepository(
  snapshotOf: SnapshotOf,
  root: string,
) {
  const path = yield* Path.Path;
  const documents = yield* skillDocumentsIn(root);
  const files = pipe(
    documents,
    Arr.map((file) => path.join(root, file)),
  );
  const texts = yield* Effect.forEach(files, readText, { concurrency: READ_CONCURRENCY });
  const urls = pipe(texts, Arr.getSomes, Arr.flatMap(unarchivedUrlsIn), Arr.dedupe);
  const found = yield* Effect.forEach(
    urls,
    (url) => Effect.map(snapshotOf(url), (timestamp): Archived => ({ url, timestamp })),
    { concurrency: ONE_AT_A_TIME },
  );
  const timestamps = new Map(
    pipe(
      found,
      Arr.flatMap(({ url, timestamp }) =>
        timestamp.pipe(
          Option.map((time) => [url, time] as const),
          Option.toArray,
        ),
      ),
    ),
  );
  yield* Effect.forEach(files, (file) => rewrite(file, timestamps), {
    concurrency: ONE_AT_A_TIME,
    discard: true,
  });
  return found;
});

/** @internal */
export const archivedLine = ({ url, timestamp }: Archived): string =>
  Option.match(timestamp, {
    onNone: () => `${url}: no snapshot`,
    onSome: (time) => `${url} -> ${snapshotUrlOf(url, time)}`,
  });
