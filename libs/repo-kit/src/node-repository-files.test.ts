import { layer } from "@effect/vitest";
import { Array as Arr, Cause, Effect, Exit, Layer, Option, Order, String as Str } from "effect";
import { ChildProcess } from "effect/process";
import { expect } from "vite-plus/test";

import { nodeRepositoryFiles, nodeServicesLayer } from "./node-repository-files.ts";
import { RepositoryFiles } from "./repository-files.ts";
import {
  FixtureFiles,
  directoryWith,
  fixtureLayer,
  gitRepositoryWith,
} from "./repository-fixtures.ts";

/** @hime5 repo-kit.test.node-repository-files.skips-untracked-dependencies */
const skipsUntrackedDependencies = Effect.gen(function* skipsUntrackedDependencies() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ "package.json": "{}\n" });
  yield* fixtures.writeFile(files.join(root, "node_modules/dep/index.js"), "export {};\n");
  yield* fixtures.writeFile(
    files.join(root, "apps/site/node_modules/dep/index.js"),
    "export {};\n",
  );
  yield* fixtures.writeFile(files.join(root, "src/main.ts"), "export {};\n");
  const listed = yield* files.listedFiles(root);

  expect(Arr.sort(listed, Order.String)).toStrictEqual(["package.json", "src/main.ts"]);
});

/** @hime5 repo-kit.test.node-repository-files.lists-only-the-index */
const listsOnlyTheIndex = Effect.gen(function* listsOnlyTheIndex() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ ".gitignore": "out/\n", "apps/site/.gitignore": "" });
  yield* fixtures.writeFile(files.join(root, "apps/draft/.gitignore"), "tmp/\n");
  const tracked = yield* files.trackedFiles(root, [":(glob)**/.gitignore"]);

  expect(Arr.sort(tracked, Order.String)).toStrictEqual([".gitignore", "apps/site/.gitignore"]);
});

/** @hime5 repo-kit.test.node-repository-files.fails-with-git */
const failsWithGit = Effect.gen(function* failsWithGit() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ "libs/kit/package.json": "{}\n" });
  yield* fixtures.writeFile(files.join(root, ".git/index"), "broken");
  const listed = yield* Effect.exit(files.listedFiles(files.join(root, "libs/kit")));
  const reason = Exit.match(listed, { onFailure: Cause.pretty, onSuccess: String });

  expect(reason).toContain("index file");
});

/** @hime5 repo-kit.test.node-repository-files.lists-nothing-outside */
const listsNothingOutside = Effect.gen(function* listsNothingOutside() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "package.json": "{}\n" });
  const listed = yield* files.listedFiles(root);

  expect(listed).toStrictEqual([]);
});

/** @hime5 repo-kit.test.node-repository-files.cwd-with-git */
const listsNothingWhenCwdOnlyHasGit = Effect.gen(function* listsNothingWhenCwdOnlyHasGit() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const cwd = yield* fixtures.makeTempDirectory;
  yield* fixtures.writeFile(files.join(cwd, ".git", "keep"), "");
  const previous = process.cwd();
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      process.chdir(cwd);
    }),
    () =>
      Effect.sync(() => {
        process.chdir(previous);
      }),
  );
  const root = yield* directoryWith({ "package.json": "{}\n" });
  const listed = yield* files.listedFiles(root);

  expect(listed).toStrictEqual([]);
});

const commitAt = Effect.fn(
  function* commitAt(root: string, date: string) {
    const handle = yield* ChildProcess.make(
      "git",
      ["-c", "user.name=msch", "-c", "user.email=msch@example.com", "commit", "-qm", "base"],
      {
        cwd: root,
        stdin: "ignore",
        env: { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
        extendEnv: true,
      },
    );
    yield* handle.exitCode;
  },
  Effect.scoped,
  Effect.orDie,
);

/** @hime5 repo-kit.test.node-repository-files.committed-at-literal */
const readsCommittedAtOfALiteralPath = Effect.gen(function* readsCommittedAtOfALiteralPath() {
  const files = yield* RepositoryFiles;
  const fixtures = yield* FixtureFiles;
  const root = yield* gitRepositoryWith({ "a[1].txt": "1\n", "a1.txt": "1\n" });
  yield* commitAt(root, "2020-01-01T00:00:00Z");
  yield* fixtures.writeFile(files.join(root, "a1.txt"), "2\n");
  yield* files.gitOutput(root, ["add", "-A"]);
  yield* commitAt(root, "2020-01-02T00:00:00Z");
  const literal = yield* files.committedAt(root, "a[1].txt");
  const other = yield* files.committedAt(root, "a1.txt");

  expect({ literal, other }).toStrictEqual({
    literal: Option.some(Date.parse("2020-01-01T00:00:00Z")),
    other: Option.some(Date.parse("2020-01-02T00:00:00Z")),
  });
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.node-repository-files.commit-messages */
const readsCommitMessages = Effect.gen(function* readsCommitMessages() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ "a.txt": "1\n" });
  yield* fixtures.commit(root);
  yield* Effect.forEach(
    ["2\n", "3\n"],
    (text) =>
      Effect.gen(function* commitText() {
        yield* fixtures.writeFile(files.join(root, "a.txt"), text);
        yield* files.gitOutput(root, ["add", "-A"]);
        yield* fixtures.commit(root);
      }),
    { concurrency: 1, discard: true },
  );
  const messages = yield* files.commitMessages(root, "HEAD~2");
  const empty = yield* files.commitMessages(root, "HEAD");

  expect(messages).toStrictEqual(["base\n", "base\n"]);
  expect(empty).toStrictEqual([]);
});

layer(fixtureLayer.pipe(Layer.provideMerge(nodeServicesLayer)))("listed files", (listed) => {
  listed.effect(
    "leaves out untracked node_modules when no .gitignore covers them",
    () => skipsUntrackedDependencies,
  );

  listed.effect(
    "fails with the reason of Git when Git cannot list a repository, which no file would hide",
    () => failsWithGit,
  );

  listed.effect("lists nothing in a directory outside of a repository", () => listsNothingOutside);

  listed.effect(
    "lists nothing when only the current directory holds a .git directory",
    () => listsNothingWhenCwdOnlyHasGit,
  );

  listed.effect("reads commit messages without Git's record newlines", () => readsCommitMessages);

  listed.effect(
    "reads the commit time of a file whose name has a glob character",
    () => readsCommittedAtOfALiteralPath,
  );
});

/** @hime5 repo-kit.test.node-repository-files.names-ignored-paths */
const namesIgnoredPaths = Effect.gen(function* namesIgnoredPaths() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ ".gitignore": "生成/\n", "説明.md": "\n" });
  const ignored = yield* files.ignoredPaths(root, ["生成/一覧.json", "説明.md"]);

  expect(ignored).toStrictEqual(["生成/一覧.json"]);
});

/** @hime5 repo-kit.test.node-repository-files.symbol-ignored-paths */
const namesIgnoredPathsWithSymbols = Effect.gen(function* namesIgnoredPathsWithSymbols() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ ".gitignore": "*.log\n" });
  const asked = ["a\nb.log", 'quote"x.log', "tab\tx.log", "space x.log"];
  const ignored = yield* files.ignoredPaths(root, asked);
  const none = yield* files.ignoredPaths(root, []);

  expect(ignored).toStrictEqual(asked);
  expect(none).toStrictEqual([]);
});

layer(fixtureLayer)("ignored paths", (ignored) => {
  ignored.effect("come back as they were asked for, also in Japanese", () => namesIgnoredPaths);

  ignored.effect(
    "come back unquoted when they hold newlines, quotes, tabs and spaces",
    () => namesIgnoredPathsWithSymbols,
  );
});

const brokenConfigRoot = Effect.fn(function* brokenConfigRoot() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ ".gitignore": "*.log\n", "a.log": "x\n" });
  yield* fixtures.writeFile(files.join(root, ".git/config"), "[broken\n");
  return root;
});

/** @hime5 repo-kit.node-repository-files-test.fails-ignored-paths-with-git */
const failsIgnoredPathsWithGit = Effect.gen(function* failsIgnoredPathsWithGit() {
  const files = yield* RepositoryFiles;
  const root = yield* brokenConfigRoot();
  const ignored = yield* Effect.exit(files.ignoredPaths(root, ["a.log"]));
  const reason = Exit.match(ignored, { onFailure: Cause.pretty, onSuccess: String });

  expect(Str.includes("bad config")(reason)).toBe(true);
});

/** @hime5 repo-kit.node-repository-files-test.fails-history-with-git */
const failsHistoryWithGit = Effect.gen(function* failsHistoryWithGit() {
  const files = yield* RepositoryFiles;
  const root = yield* brokenConfigRoot();
  const messages = yield* Effect.exit(files.commitMessages(root, "HEAD"));
  const history = yield* Effect.exit(files.history(root));
  const messageReason = Exit.match(messages, { onFailure: Cause.pretty, onSuccess: String });
  const historyReason = Exit.match(history, { onFailure: Cause.pretty, onSuccess: String });

  expect({
    messages: Str.includes("bad config")(messageReason),
    history: Str.includes("bad config")(historyReason),
  }).toStrictEqual({ messages: true, history: true });
});

/** @hime5 repo-kit.node-repository-files-test.keeps-empty-outside-repository */
const keepsEmptyOutsideRepository = Effect.gen(function* keepsEmptyOutsideRepository() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "package.json": "{}\n" });
  const ignored = yield* files.ignoredPaths(root, ["a.log"]);
  const messages = yield* files.commitMessages(root, "HEAD");
  const history = yield* files.history(root);

  expect({ ignored, messages, history }).toStrictEqual({ ignored: [], messages: [], history: "" });
});

/** @hime5 repo-kit.node-repository-files-test.keeps-empty-without-commits */
const keepsEmptyWithoutCommits = Effect.gen(function* keepsEmptyWithoutCommits() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "a.txt": "1\n" });
  yield* fixtures.commitAll(root);
  const messages = yield* files.commitMessages(root, "HEAD");
  const history = yield* files.history(root);

  expect({ messages, history }).toStrictEqual({ messages: [], history: "" });
});

/** @hime5 repo-kit.node-repository-files-test.keeps-empty-for-missing-base-revision */
const keepsEmptyForMissingBaseRevision = Effect.gen(function* keepsEmptyForMissingBaseRevision() {
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({ "a.txt": "1\n" });
  const messages = yield* files.commitMessages(root, "HEAD~2");

  expect(messages).toStrictEqual([]);
});

layer(fixtureLayer)("git failures", (git) => {
  git.effect(
    "fails ignoredPaths when Git fails inside a repository",
    () => failsIgnoredPathsWithGit,
  );

  git.effect(
    "fails commitMessages and history when Git fails inside a repository",
    () => failsHistoryWithGit,
  );

  git.effect(
    "keeps ignoredPaths, commitMessages and history empty outside a repository",
    () => keepsEmptyOutsideRepository,
  );

  git.effect(
    "keeps commitMessages and history empty in a repository without commits",
    () => keepsEmptyWithoutCommits,
  );

  git.effect(
    "keeps commitMessages empty when the base revision does not exist",
    () => keepsEmptyForMissingBaseRevision,
  );
});

layer(fixtureLayer)("tracked files", (tracked) => {
  tracked.effect(
    "lists the files of the index that match and leaves out a file the working tree alone holds",
    () => listsOnlyTheIndex,
  );
});

/** @hime5 repo-kit.test.node-repository-files.separates-with-slash-on-windows */
const separatesWithSlashOnWindows = Effect.gen(function* separatesWithSlashOnWindows() {
  const files = yield* RepositoryFiles;

  expect(files.relative(String.raw`C:\repo`, String.raw`C:\repo\libs\kit`)).toBe("libs/kit");
  expect(files.join(String.raw`libs\kit`, String.raw`src\index.ts`)).toBe("libs/kit/src/index.ts");
  expect(files.resolve(String.raw`C:\repo`, "libs")).toBe("C:/repo/libs");
  expect(files.dirname(String.raw`C:\repo\libs\kit`)).toBe("C:/repo/libs");
  expect(files.basename(String.raw`C:\repo\libs`)).toBe("libs");
});

layer(nodeRepositoryFiles)("paths", (paths) => {
  paths.effect("separates the segments with a slash on Windows", () => separatesWithSlashOnWindows);
});
