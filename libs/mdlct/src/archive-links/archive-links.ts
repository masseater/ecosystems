import { Array as Arr, Effect, FileSystem, Option, Path, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { linksOf, needsArchive, readSkillDocument, readSkillDocuments } from "#/skill/index.ts";
import type { SkillDocumentFile } from "#/skill/index.ts";

import { withSnapshots } from "./rewrite.ts";

/** @hime5 mdlct.archive-links.one-at-a-time Concurrency of one, so archive lookups and file rewrites run in sequence and do not overload the archive service. */
const ONE_AT_A_TIME = 1;

/** @internal */
export interface Archived {
  readonly url: string;
  readonly snapshot: Option.Option<string>;
}

/** @internal */
export type SnapshotOf = (
  url: string,
) => Effect.Effect<Option.Option<string>, never, HttpClient.HttpClient>;

const unarchivedIn = (skill: SkillDocumentFile): readonly string[] =>
  pipe(
    linksOf(readSkillDocument(skill.text)),
    Arr.map((target) => target.url),
    Arr.filter(needsArchive),
  );

const rewrite = Effect.fn("rewrite")(function* rewrite(
  root: string,
  skill: SkillDocumentFile,
  snapshots: ReadonlyMap<string, string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = withSnapshots(skill.text, snapshots);
  if (text !== skill.text) {
    yield* fs.writeFileString(path.join(root, skill.file), text);
  }
});

/** @internal */
export const archiveRepository = Effect.fn("archiveRepository")(function* archiveRepository(
  snapshotOf: SnapshotOf,
  root: string,
) {
  const skills = yield* readSkillDocuments(root);
  const urls = pipe(skills, Arr.flatMap(unarchivedIn), Arr.dedupe);
  const found = yield* Effect.forEach(
    urls,
    (url) => Effect.map(snapshotOf(url), (snapshot): Archived => ({ url, snapshot })),
    { concurrency: ONE_AT_A_TIME },
  );
  const snapshots = new Map(
    pipe(
      found,
      Arr.flatMap(({ url, snapshot }) =>
        Option.match(snapshot, { onNone: () => [], onSome: (saved) => [[url, saved] as const] }),
      ),
    ),
  );
  yield* Effect.forEach(skills, (skill) => rewrite(root, skill, snapshots), {
    concurrency: ONE_AT_A_TIME,
    discard: true,
  });
  return found;
});

/** @internal */
export const archivedLine = ({ url, snapshot }: Archived): string =>
  Option.match(snapshot, {
    onNone: () => `${url}: no snapshot`,
    onSome: (saved) => `${url} -> ${saved}`,
  });
