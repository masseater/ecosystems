import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import { field, run, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.test.verify-steps.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.verify-steps.patient */
const PATIENT = 30_000;

/** @hime5 ecosystems.test.verify-steps.step */
const STEP = 1;

/** @hime5 ecosystems.test.verify-steps.from-end */
const FROM_END = 1;

/** @hime5 ecosystems.test.verify-steps.commits-ahead */
const COMMITS_AHEAD = 1;

/** @hime5 ecosystems.test.verify-steps.messages */
const MESSAGES: readonly string[] = ["judged", "cancelled", "replaced", "pushed"];

/** @hime5 ecosystems.test.verify-steps.unchecked */
const UNCHECKED: readonly string[] = ["pushed", "replaced", "cancelled"];

/** @hime5 ecosystems.test.verify-steps.mark */
const MARK = "verify-judged-verify-shard";

/** @hime5 ecosystems.test.verify-steps.marks-route */
const MARKS_ROUTE = `repos/owner/name/actions/artifacts?name=${MARK}&per_page=100`;

/** @hime5 ecosystems.test.verify-steps.gh */
const GH = `#!/usr/bin/env node
const { readFileSync } = require("node:fs");
const [, , command, route] = process.argv;
const answers = JSON.parse(readFileSync(process.env.ANSWERS, "utf8"));
if (command === "api") {
  if (answers[route] === undefined) {
    console.error("HTTP 403");
    process.exit(1);
  }
  console.log(JSON.stringify(answers[route]));
}
`;

/** @hime5 ecosystems.test.verify-steps.answers */
type Answers = Readonly<Record<string, unknown>>;

/** @hime5 ecosystems.test.verify-steps.environment */
type Environment = Readonly<Record<string, string>>;

/** @hime5 ecosystems.test.verify-steps.given */
interface Given {
  readonly readable: boolean;
  readonly full: string;
  readonly depth: readonly string[];
}

/** @hime5 ecosystems.test.verify-steps.place */
interface Place {
  readonly root: string;
  readonly clone: string;
  readonly newest: readonly string[];
}

/** @hime5 ecosystems.test.verify-steps.checked */
interface Checked {
  readonly messages: readonly string[];
  readonly mark: string;
}

const git = (cwd: string, ...args: readonly string[]): string => run("git", args, { cwd });

const stepOf = (id: string): string => {
  const text = readFileSync(path.join(import.meta.dirname, "action.yml"), "utf8");
  const action = Result.getOrThrow(Yaml.parse(text));
  const steps = field(field(action, "runs"), "steps");
  if (!Array.isArray(steps)) {
    throw new TypeError("steps is not an array");
  }
  const step: unknown = steps.find((candidate: unknown) => field(candidate, "id") === id);
  return stringField(step, "run");
};

const committed = (origin: string, message: string): string => {
  const author = ["-c", "user.name=a", "-c", "user.email=a@example.com"];
  git(origin, ...author, "commit", "--quiet", "--allow-empty", "--message", message);
  return git(origin, "rev-parse", "HEAD");
};

const placeIn = (root: string, { depth }: Given): Place => {
  const origin = path.join(root, "origin");
  mkdirSync(origin);
  git(origin, "init", "--quiet", "--initial-branch=main");
  const shas = MESSAGES.map((message) => committed(origin, message));
  git(root, "clone", "--quiet", ...depth, `file://${origin}`, "clone");
  return { root, clone: path.join(root, "clone"), newest: shas.toReversed() };
};

const marksOf = (sha: string | undefined, { readable }: Given): Answers => {
  if (!readable) {
    return {};
  }
  const artifacts = [{ workflow_run: { head_sha: sha, head_branch: "main" } }];
  return { [MARKS_ROUTE]: { artifacts } };
};

const answersOf = ({ newest }: Place, given: Given): Answers => {
  const [head = "", before = ""] = newest;
  const listed = newest.map((sha, index) => ({
    sha,
    parents: newest.slice(index + STEP, index + STEP + STEP).map((parent) => ({ sha: parent })),
  }));
  return {
    ...marksOf(newest.at(-FROM_END), given),
    [`repos/owner/name/commits?sha=${head}&per_page=100&page=1`]: listed,
    [`repos/owner/name/compare/${before}...${head}`]: {
      merge_base_commit: { sha: before },
      total_commits: COMMITS_AHEAD,
    },
  };
};

const environmentOf = ({ root, newest }: Place, { full }: Given): Environment => {
  const [head = "", before = ""] = newest;
  return {
    ANSWERS: path.join(root, "answers.json"),
    BEFORE_SHA: before,
    DEFAULT_BRANCH: "main",
    FULL_HISTORY: full,
    GH_TOKEN: "token",
    GITHUB_ACTION_PATH: import.meta.dirname,
    GITHUB_BASE_REF: "",
    GITHUB_EVENT_NAME: "push",
    GITHUB_JOB: "shard",
    GITHUB_OUTPUT: path.join(root, "output"),
    GITHUB_REF: "refs/heads/main",
    GITHUB_REF_NAME: "main",
    GITHUB_REPOSITORY: "owner/name",
    GITHUB_SHA: head,
    GITHUB_WORKFLOW: "verify",
    PATH: `${root}${path.delimiter}${String(process.env["PATH"])}`,
    VERIFY_BASE: path.join(root, "base.json"),
  };
};

const outputIn = ({ root }: Place, name: string): string => {
  const lines = readFileSync(path.join(root, "output"), "utf8").split("\n");
  const line = lines.find((entry) => entry.startsWith(`${name}=`)) ?? "";
  return line.slice(`${name}=`.length);
};

const runStep = ({ clone }: Place, id: string, env: Environment): void => {
  run("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", stepOf(id)], { cwd: clone, env });
};

const checkedBy = (given: Given): Checked => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "verify-steps-"));
  const place = placeIn(directory.path, given);
  const env = environmentOf(place, given);
  writeFileSync(path.join(place.root, "gh"), GH, { mode: EXECUTABLE });
  writeFileSync(path.join(place.root, "answers.json"), JSON.stringify(answersOf(place, given)));
  runStep(place, "base", env);
  runStep(place, "fetch", { ...env, DEPTH: outputIn(place, "depth") });
  const range = `${outputIn(place, "base")}..HEAD`;
  const left: unknown = JSON.parse(readFileSync(path.join(place.root, "base.json"), "utf8"));
  return {
    messages: git(place.clone, "log", "--format=%s", range).split("\n"),
    mark: stringField(left, "mark"),
  };
};

test("a run checks the commits that cancelled and replaced runs left unchecked", () => {
  const checked = checkedBy({ readable: true, full: "false", depth: ["--depth=1"] });

  expect(checked).toStrictEqual({ messages: UNCHECKED, mark: MARK });
});

test("a run that needs the whole history fetches the rest of it", () => {
  const checked = checkedBy({ readable: true, full: "true", depth: ["--depth=1"] });

  expect(checked).toStrictEqual({ messages: UNCHECKED, mark: MARK });
});

test("a run that needs the whole history accepts a checkout that already has it", () => {
  const checked = checkedBy({ readable: true, full: "true", depth: [] });

  expect(checked).toStrictEqual({ messages: UNCHECKED, mark: MARK });
});

test("a run that cannot read the marks fails", { timeout: PATIENT }, () => {
  const given = { readable: false, full: "false", depth: ["--depth=1"] };

  expect(() => checkedBy(given)).toThrow("Command failed");
});
