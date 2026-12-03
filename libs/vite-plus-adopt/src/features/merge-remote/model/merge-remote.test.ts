import { layer as fixtureLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { assertTrue, strictEqual } from "@effect/vitest/utils";
import { Effect, Exit, FileSystem, Path, String as Str } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { defaultBranchOf, mergeRemote } from "./merge-remote.ts";

const IDENTITY = ["-c", "user.name=test", "-c", "user.email=test@example.com"];

const run = (cwd: string, args: readonly string[]) =>
  ChildProcessSpawner.ChildProcessSpawner.pipe(
    Effect.flatMap((spawner) =>
      spawner.string(ChildProcess.make("git", [...IDENTITY, ...args], { cwd })),
    ),
    Effect.orDie,
  );

const commit = (cwd: string, file: string, text: string) =>
  Effect.gen(function* write() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.writeFileString(path.join(cwd, file), text).pipe(Effect.orDie);
    yield* run(cwd, ["add", file]);
    yield* run(cwd, ["commit", "-q", "-m", file]);
  });

const clones = Effect.gen(function* setUp() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const top = yield* fs.makeTempDirectoryScoped({ prefix: "merge-remote-" }).pipe(Effect.orDie);
  const remote = path.join(top, "remote.git");
  const upstream = path.join(top, "upstream");
  const local = path.join(top, "local");
  yield* run(top, ["init", "-q", "--bare", "-b", "main", remote]);
  yield* run(top, ["clone", "-q", remote, upstream]);
  yield* commit(upstream, "a.txt", "a\n");
  yield* run(upstream, ["push", "-q", "origin", "HEAD:main"]);
  yield* run(top, ["clone", "-q", remote, local]);
  yield* run(local, ["config", "user.name", "test"]);
  yield* run(local, ["config", "user.email", "test@example.com"]);
  yield* run(local, ["checkout", "-q", "-b", "work"]);
  return { upstream, local };
});

const passesWhenCurrent = Effect.gen(function* current() {
  const { local } = yield* clones;
  yield* commit(local, "b.txt", "b\n");
  const exit = yield* Effect.exit(mergeRemote(local));
  assertTrue(Exit.isSuccess(exit));
});

const mergesNewCommits = Effect.gen(function* merges() {
  const { upstream, local } = yield* clones;
  yield* commit(local, "b.txt", "b\n");
  yield* commit(upstream, "c.txt", "c\n");
  yield* run(upstream, ["push", "-q", "origin", "HEAD:main"]);
  const exit = yield* Effect.exit(mergeRemote(local));
  assertTrue(Exit.isFailure(exit));
  const contained = yield* run(local, ["log", "--format=%s", "-3"]);
  assertTrue(Str.includes("c.txt")(contained));
});

const abortsOnConflict = Effect.gen(function* conflicts() {
  const { upstream, local } = yield* clones;
  yield* commit(local, "a.txt", "local\n");
  yield* commit(upstream, "a.txt", "upstream\n");
  yield* run(upstream, ["push", "-q", "origin", "HEAD:main"]);
  const exit = yield* Effect.exit(mergeRemote(local));
  assertTrue(Exit.isFailure(exit));
  strictEqual(yield* run(local, ["status", "--porcelain"]), "");
});

layer(fixtureLayer)("merging the remote before a push", (it) => {
  it.effect("passes when the branch already has the remote commits", () =>
    Effect.scoped(passesWhenCurrent),
  );
  it.effect("merges new commits of the default branch and asks for another push", () =>
    Effect.scoped(mergesNewCommits),
  );
  it.effect("aborts the merge when it conflicts", () => Effect.scoped(abortsOnConflict));
  it.effect("reads the default branch from ls-remote", () =>
    Effect.sync(() => {
      strictEqual(defaultBranchOf("ref: refs/heads/trunk\tHEAD\nabc\tHEAD\n"), "trunk");
      strictEqual(defaultBranchOf(""), "main");
    }),
  );
});
