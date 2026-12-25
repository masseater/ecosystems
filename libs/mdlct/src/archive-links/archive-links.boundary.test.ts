import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Layer, Option, Path, Record as Rec } from "effect";
import { FetchHttpClient } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { expect } from "vite-plus/test";

import { archiveRepository } from "./archive-links.ts";

/** @hime5 mdlct.test.archive-links.first */
const FIRST = "skills/first/SKILL.md";

/** @hime5 mdlct.test.archive-links.second */
const SECOND = "skills/second/SKILL.md";

/** @hime5 mdlct.test.archive-links.page */
const PAGE = "https://example.com/article";

/** @hime5 mdlct.test.archive-links.timestamp */
const TIMESTAMP = "20260101000000";

/** @hime5 mdlct.test.archive-links.linked */
const LINKED = `[page](${PAGE})\n`;

/** @hime5 mdlct.test.archive-links.archived */
const ARCHIVED = `[page](https://web.archive.org/web/${TIMESTAMP}/${PAGE})\n`;

const git = Effect.fn(function* git(root: string, ...words: readonly string[]) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* spawner.exitCode(ChildProcess.make("git", words, { cwd: root }));
});

const repositoryOf = Effect.fn(function* repositoryOf(files: Readonly<Record<string, string>>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  for (const [name, text] of Rec.toEntries(files)) {
    const file = path.join(root, name);
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text);
  }
  yield* git(root, "init", "-q");
  yield* git(root, "add", ".");
  return { fs, root, first: path.join(root, FIRST), second: path.join(root, SECOND) };
});

const savedAfter = (
  change: ReturnType<FileSystem.FileSystem["writeFileString"]>,
): Effect.Effect<Option.Option<string>> =>
  change.pipe(Effect.orDie, Effect.as(Option.some(TIMESTAMP)));

const keepsAnEdit = Effect.fn(function* keepsAnEdit() {
  const { fs, root, first } = yield* repositoryOf({ [FIRST]: LINKED });
  const edit = fs.writeFileString(first, `Edited.\n\n${LINKED}`);
  yield* archiveRepository(() => savedAfter(edit), root);
  const text = yield* fs.readFileString(first);

  expect(text).toBe(`Edited.\n\n${ARCHIVED}`);
}, Effect.scoped);

const keepsADeletion = Effect.fn(function* keepsADeletion() {
  const { fs, root, first, second } = yield* repositoryOf({ [FIRST]: LINKED, [SECOND]: LINKED });
  yield* archiveRepository(() => savedAfter(fs.remove(first, { force: true })), root);
  const isThere = yield* fs.exists(first);
  const text = yield* fs.readFileString(second);

  expect({ isThere, text }).toStrictEqual({ isThere: false, text: ARCHIVED });
}, Effect.scoped);

const skipsAGoneDocument = Effect.fn(function* skipsAGoneDocument() {
  const { fs, root, first, second } = yield* repositoryOf({ [FIRST]: LINKED, [SECOND]: LINKED });
  yield* fs.remove(first);
  yield* archiveRepository(() => Effect.succeedSome(TIMESTAMP), root);
  const text = yield* fs.readFileString(second);

  expect(text).toBe(ARCHIVED);
}, Effect.scoped);

const leavesOtherEncodings = Effect.fn(function* leavesOtherEncodings() {
  const { fs, root, first } = yield* repositoryOf({ [FIRST]: LINKED });
  const bytes = Buffer.from(`${LINKED}caf\u00E9\n`, "latin1");
  yield* fs.writeFile(first, bytes);
  yield* archiveRepository(() => Effect.succeedSome(TIMESTAMP), root);
  const written = yield* fs.readFile(first);

  expect(Arr.fromIterable(written)).toStrictEqual(Arr.fromIterable(bytes));
}, Effect.scoped);

const asksOnce = Effect.fn(function* asksOnce() {
  const { root } = yield* repositoryOf({ [FIRST]: `${LINKED}\n<${PAGE}>\n`, [SECOND]: LINKED });
  const ask = archiveRepository(() => Effect.succeedSome(TIMESTAMP), root).pipe(
    Effect.map(Arr.map(({ url }) => url)),
  );
  const first = yield* ask;
  const second = yield* ask;

  expect({ first, second }).toStrictEqual({ first: [PAGE], second: [] });
}, Effect.scoped);

layer(Layer.merge(nodeServices, FetchHttpClient.layer))("archiveRepository", (it) => {
  it.effect("keeps an edit made while it waits for a snapshot", () => keepsAnEdit());

  it.effect("leaves a document deleted while it waits deleted, and rewrites the others", () =>
    keepsADeletion(),
  );

  it.effect("skips a document that git lists and that is gone", () => skipsAGoneDocument());

  it.effect("leaves a document that is not UTF-8 byte for byte", () => leavesOtherEncodings());

  it.effect("asks once for a page, and for none on a second run", () => asksOnce());
});
