import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { describe, expect, test } from "vite-plus/test";

import { field, isRecord } from "./runner.ts";

/** @hime5 ecosystems.test.workflows.start */
const START = "$/.github/shared-actions/start-release";

/** @hime5 ecosystems.test.workflows.history */
const HISTORY = "$/.github/shared-actions/pr-history";

/** @hime5 ecosystems.test.workflows.directory */
const WORKFLOWS = path.join(import.meta.dirname, "../../workflows");

const expression = (text: string): string => ["${{", text, "}}"].join(" ");

/** @hime5 ecosystems.test.workflows.planned-commit */
const PLANNED_COMMIT = expression("fromJSON(needs.plan.outputs.plan).commit");

/** @hime5 ecosystems.test.workflows.fields */
type Fields = Readonly<Record<string, unknown>>;

/** @hime5 ecosystems.test.workflows.job */
interface Job {
  readonly name: string;
  readonly strategy: unknown;
  readonly needs: unknown;
  readonly condition: unknown;
  readonly permissions: Fields;
  readonly steps: readonly Fields[];
}

const fieldsOf = (value: unknown): Fields => {
  if (isRecord(value)) {
    return value;
  }
  return {};
};

const stepsOf = (job: unknown): readonly Fields[] => {
  const steps = field(job, "steps");
  if (Array.isArray(steps)) {
    return steps.map((step: unknown) => fieldsOf(step));
  }
  return [];
};

const jobsOf = (workflow: string): readonly Job[] => {
  const text = readFileSync(path.join(WORKFLOWS, workflow), "utf8");
  const parsed = Result.getOrThrow(Yaml.parse(text));
  return Object.entries(fieldsOf(field(parsed, "jobs"))).map(([name, job]) => ({
    name,
    strategy: field(job, "strategy"),
    needs: field(job, "needs"),
    condition: field(job, "if"),
    permissions: fieldsOf(field(job, "permissions")),
    steps: stepsOf(job),
  }));
};

const jobNamed = (workflow: string, name: string): Job => {
  const found = jobsOf(workflow).find((job) => job.name === name);
  if (found === undefined) {
    throw new TypeError(`${workflow} has no job ${name}`);
  }
  return found;
};

const startsRelease = ({ steps }: Job): boolean =>
  steps.some(({ uses, run }) => uses === START || String(run).includes("release.yml"));

const environmentOf = (job: string, command: string): Fields => {
  const { steps } = jobNamed("publish.yml", job);
  const step = fieldsOf(steps.find(({ run }) => String(run).includes(command)));
  return fieldsOf(step["env"]);
};

/** @hime5 ecosystems.test.workflows.most-commits-in-two-hours */
const MOST_COMMITS_IN_TWO_HOURS = 24;

const checkoutsOf = (workflow: string, job: string): readonly Fields[] =>
  jobNamed(workflow, job)
    .steps.filter(({ uses }) => String(uses).startsWith("actions/checkout@"))
    .map((step) => fieldsOf(step["with"]));

const checkedOut = (job: string): readonly unknown[] =>
  checkoutsOf("publish.yml", job).map(({ ref }) => ref);

const commandOf = (workflow: string, job: string, part: string): string => {
  const commands = jobNamed(workflow, job).steps.map(({ run }) => String(run));
  const found = commands.find((command) => command.includes(part));
  if (found === undefined) {
    throw new TypeError(`no step of ${job} runs ${part}`);
  }
  return found;
};

const dealt = (workspaces: readonly string[]): unknown => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "compat-plan-"));
  const output = path.join(directory.path, "output");
  spawnSync("bash", ["-e", "-c", commandOf("verify.yml", "compat-plan", "groups=")], {
    env: { ...process.env, DIRECTORIES: JSON.stringify(workspaces), GITHUB_OUTPUT: output },
  });
  const [, groups = ""] = readFileSync(output, "utf8").split("groups=");
  return JSON.parse(groups);
};

/** @hime5 ecosystems.test.workflows.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.workflows.vp */
const VP = '#!/usr/bin/env bash\nprintf "%s\\n" "$@" > "$SEEN"\n';

const nativeBuild = (target: string): readonly string[] => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "native-build-"));
  const seen = path.join(directory.path, "seen");
  writeFileSync(path.join(directory.path, "vp"), VP, { mode: EXECUTABLE });
  spawnSync("bash", ["-e", "-c", commandOf("publish.yml", "native", "native:release")], {
    env: {
      CROSS_TARGET: target,
      DIRECTORY: "libs/alpha",
      PATH: `${directory.path}${path.delimiter}${String(process.env["PATH"])}`,
      SEEN: seen,
    },
  });
  return readFileSync(seen, "utf8").trimEnd().split("\n");
};

describe("the compatibility checks of a verify run", () => {
  test("are dealt evenly to four jobs, or to one each when there are fewer", () => {
    expect(dealt(["a", "b", "c", "d", "e", "f", "g", "h", "i"])).toStrictEqual([
      "a e i",
      "b f",
      "c g",
      "d h",
    ]);
    expect(dealt(["a", "b"])).toStrictEqual(["a", "b"]);
  });

  test("start no job when no workspace needs one", () => {
    expect(dealt([])).toStrictEqual([]);
    expect(jobNamed("verify.yml", "compat").condition).toBe(
      "needs.compat-plan.outputs.groups != '[]'",
    );
  });

  test("give every job one of the groups, and let it end whatever the others do", () => {
    expect(jobNamed("verify.yml", "compat").strategy).toStrictEqual({
      "fail-fast": false,
      matrix: { workspaces: expression("fromJSON(needs.compat-plan.outputs.groups)") },
    });
  });
});

describe("the end of a publish run", () => {
  test("starts the release workflow, after every other job and whatever became of them", () => {
    const jobs = jobsOf("publish.yml");
    const names = jobs.map(({ name }) => name);
    const started = jobs
      .filter((job) => startsRelease(job))
      .map(({ name, needs, condition }) => ({ name, needs, condition }));

    expect(started).toStrictEqual([
      {
        name: "start-release",
        needs: names.filter((name) => name !== "start-release"),
        condition: "always() && github.ref == 'refs/heads/main'",
      },
    ]);
  });

  test("is the only job that may start a workflow, and may do nothing else", () => {
    const allowed = jobsOf("publish.yml")
      .filter(({ permissions }) => permissions["actions"] === "write")
      .map(({ name, permissions }) => ({ name, permissions }));

    expect(allowed).toStrictEqual([{ name: "start-release", permissions: { actions: "write" } }]);
  });
});

describe("the addon jobs of a publish run", () => {
  test("builds an addon for the system of the runner, or for macOS on Linux with Zig", () => {
    const build = ["run", "--filter", "./libs/alpha", "native:release"];
    const { steps } = jobNamed("publish.yml", "native");
    const zig = steps.find(({ uses }) => uses === "$/.github/shared-actions/zigbuild");

    expect(nativeBuild("")).toStrictEqual(build);
    expect(nativeBuild("darwin-arm64")).toStrictEqual([...build, "--target", "darwin-arm64"]);
    expect(zig).toStrictEqual({
      id: "zigbuild",
      if: "runner.os == 'Linux' && startsWith(matrix.platform.target, 'darwin-')",
      uses: "$/.github/shared-actions/zigbuild",
    });
    expect(environmentOf("native", "native:release")["CROSS_TARGET"]).toBe(
      expression("steps.zigbuild.outcome == 'success' && matrix.platform.target || ''"),
    );
  });

  test("installs the linker that Cargo is set to use before it builds an addon on Linux", () => {
    const { steps } = jobNamed("publish.yml", "native");
    const setup = fieldsOf(steps.find(({ uses }) => String(uses).endsWith("/setup")));

    expect(field(setup["with"], "toolchain")).toBe(
      expression("runner.os == 'Linux' && 'tools' || 'none'"),
    );
  });
});

describe("a publish run", () => {
  test("may read whether its commit passed verify, in a private repository too", () => {
    expect(jobNamed("publish.yml", "plan").permissions).toStrictEqual({
      actions: "read",
      contents: "read",
    });
  });

  test("builds and checks the files of a release from the commit that the plan names", () => {
    expect([checkedOut("build"), checkedOut("check")]).toStrictEqual([
      [PLANNED_COMMIT],
      [PLANNED_COMMIT],
    ]);
  });

  test("tells the step that uploads those files which commit they come from", () => {
    const { ASSETS_COMMIT } = environmentOf("release", "msch publish release");

    expect(ASSETS_COMMIT).toBe(PLANNED_COMMIT);
  });

  test("lets the step that publishes to npm read the tags, and no more than read", () => {
    const { GH_TOKEN } = environmentOf("npm", "msch publish npm");

    expect(GH_TOKEN).toBe(expression("github.token"));
    expect(jobNamed("publish.yml", "npm").permissions).toStrictEqual({
      contents: "read",
      "id-token": "write",
    });
  });
});

test("every verify run of main that passes starts the release workflow, whatever started it", () => {
  const { needs, condition } = jobNamed("verify.yml", "release");

  expect({ needs, condition }).toStrictEqual({
    needs: "verify",
    condition: "github.ref == 'refs/heads/main'",
  });
});

const conditionsIn = ({ steps }: Job, wanted: (step: Fields) => boolean): readonly unknown[] =>
  steps.filter((step) => wanted(step)).map((step) => step["if"]);

const readsPull = (step: Fields): boolean => fieldsOf(step["env"])["VPA_BASE"] === "HEAD^1";

const isHistory = ({ uses }: Fields): boolean => uses === HISTORY;

const historyFirst = ({ steps }: Job): boolean =>
  steps.findIndex((step) => isHistory(step)) < steps.findIndex((step) => readsPull(step));

test("a job that checks the commits of a pull request fetches the history before them first", () => {
  const jobs = readdirSync(WORKFLOWS)
    .flatMap((workflow) => jobsOf(workflow))
    .filter(({ steps }) => steps.some((step) => readsPull(step)));

  expect(jobs.map(({ name }) => name).toSorted()).toStrictEqual(["verify-renovate"]);
  expect(jobs.map((job) => historyFirst(job))).toStrictEqual([true]);
  expect(jobs.map((job) => conditionsIn(job, isHistory))).toStrictEqual(
    jobs.map((job) => conditionsIn(job, readsPull)),
  );
});

test("the daily run has more history than the commits that main gets within two hours", () => {
  const [checkout = {}] = checkoutsOf("daily.yml", "daily");

  expect(checkout["fetch-depth"]).toBeGreaterThan(MOST_COMMITS_IN_TWO_HOURS);
});
