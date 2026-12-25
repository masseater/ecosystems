import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { describe, expect, test } from "vite-plus/test";

import { field, run, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.test.pr-history.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.pr-history.gh */
const GH = "#!/usr/bin/env bash\n";

/** @hime5 ecosystems.test.pr-history.identity */
const IDENTITY: readonly string[] = ["-c", "user.name=a", "-c", "user.email=a@example.com"];

const git = (cwd: string, ...args: readonly string[]): string => run("git", args, { cwd });

const commit = (origin: string, branch: string, messages: readonly string[]): void => {
  git(origin, "switch", "--quiet", branch);
  for (const message of messages) {
    git(origin, ...IDENTITY, "commit", "--quiet", "--allow-empty", "--message", message);
  }
};

const merge = (origin: string, branch: string, message: string): void => {
  git(origin, ...IDENTITY, "merge", "--quiet", "--no-ff", "--message", message, branch);
};

const command = (): string => {
  const text = readFileSync(path.join(import.meta.dirname, "action.yml"), "utf8");
  const action = Result.getOrThrow(Yaml.parse(text));
  const steps = field(field(action, "runs"), "steps");
  if (!Array.isArray(steps)) {
    throw new TypeError("steps is not an array");
  }
  const step: unknown = steps.find((candidate: unknown) => field(candidate, "id") === "fetch");
  return stringField(step, "run");
};

const originIn = (root: string, build: (origin: string) => void): string => {
  const origin = path.join(root, "origin");
  mkdirSync(origin);
  git(origin, "init", "--quiet", "--initial-branch=main");
  git(origin, "config", "uploadpack.allowFilter", "true");
  git(origin, ...IDENTITY, "commit", "--quiet", "--allow-empty", "--message", "oldest");
  git(origin, "branch", "pull");
  build(origin);
  git(origin, "switch", "--quiet", "--detach", "main");
  merge(origin, "pull", "merged");
  return origin;
};

const checkedOut = (root: string, origin: string): string => {
  const clone = path.join(root, "clone");
  mkdirSync(clone);
  git(clone, "init", "--quiet");
  git(clone, "remote", "add", "origin", `file://${origin}`);
  git(clone, "fetch", "--quiet", "--no-tags", "--depth=2", "origin", "HEAD");
  git(clone, "checkout", "--quiet", "--detach", "FETCH_HEAD");
  return clone;
};

const commitsOfPull = (build: (origin: string) => void): readonly string[] => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "pr-history-"));
  const root = directory.path;
  const clone = checkedOut(root, originIn(root, build));
  writeFileSync(path.join(root, "gh"), GH, { mode: EXECUTABLE });
  const env = {
    GH_TOKEN: "token",
    GITHUB_SHA: git(clone, "rev-parse", "HEAD"),
    PATH: `${root}${path.delimiter}${String(process.env["PATH"])}`,
  };
  run("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", command()], { cwd: clone, env });
  return git(clone, "log", "--format=%s", "HEAD^1..HEAD").split("\n");
};

describe("the commits of a pull request", () => {
  test("are the new ones alone when main went on after the branch left it", () => {
    const commits = commitsOfPull((origin) => {
      commit(origin, "pull", ["first", "second"]);
      commit(origin, "main", ["later", "still later", "even later", "newest"]);
    });

    expect(commits).toStrictEqual(["merged", "second", "first"]);
  });

  test("are the new ones alone when the branch took main in between", () => {
    const commits = commitsOfPull((origin) => {
      commit(origin, "main", ["later", "still later"]);
      commit(origin, "pull", ["first"]);
      merge(origin, "main", "took main");
      commit(origin, "pull", ["second"]);
      commit(origin, "main", ["even later", "newest"]);
    });

    expect(commits).toStrictEqual(["merged", "second", "took main", "first"]);
  });

  test("are found in a repository that the checkout already holds whole", () => {
    const commits = commitsOfPull((origin) => {
      commit(origin, "pull", ["first"]);
    });

    expect(commits).toStrictEqual(["merged", "first"]);
  });
});
