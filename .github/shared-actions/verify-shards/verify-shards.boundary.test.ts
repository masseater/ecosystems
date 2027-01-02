import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Result } from "effect";
import { Yaml } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import { EXIT_FAILURE, field } from "#shared/runner.ts";

/** @hime5 ecosystems.test.verify-shards-gate.lone-report */
const LONE_REPORT = 1;

/** @hime5 ecosystems.test.verify-shards-gate.step */
const STEP = 1;

/** @hime5 ecosystems.test.verify-shards-gate.shards */
const SHARDS: readonly string[] = ["0", "1", "2", "3"];

/** @hime5 ecosystems.test.verify-shards-gate.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.verify-shards-gate.nothing */
const NOTHING = "nothing";

/** @hime5 ecosystems.test.verify-shards-gate.gate */
interface Gate {
  readonly status: number | null;
  readonly problems: readonly string[];
  readonly saved: unknown;
}

const linesOf = (text: string): readonly string[] => text.split("\n").filter((line) => line !== "");

const savingStep = (): unknown => {
  const text = readFileSync(path.join(import.meta.dirname, "action.yml"), "utf8");
  const action = Result.getOrThrow(Yaml.parse(text));
  const steps = field(field(action, "runs"), "steps");
  if (!Array.isArray(steps)) {
    throw new TypeError("steps is not an array");
  }
  return steps.find((step: unknown) =>
    String(field(step, "uses")).startsWith("actions/cache/save@"),
  );
};

const factOf = (line: string): string => {
  const [name = "", value = ""] = line.split("=");
  return `steps.check.outputs.${name} == '${value}'`;
};

const isSaved = (outputs: string): boolean => {
  const facts = new Set(["always()", "steps.check.outcome != 'skipped'"]);
  for (const line of linesOf(outputs)) {
    facts.add(factOf(line));
  }
  const condition = String(field(savingStep(), "if"));
  return condition.split(" && ").every((part) => facts.has(part));
};

const folderOf = (root: string, shard: string, sent: number): string => {
  if (sent === LONE_REPORT) {
    return root;
  }
  return path.join(root, `verify-shard-${shard}`);
};

const sendReports = (root: string, sent: readonly string[]): void => {
  for (const shard of sent) {
    const folder = folderOf(root, shard, sent.length);
    mkdirSync(folder, { recursive: true });
    const report = {
      shard: Number(shard),
      shards: SHARDS.length,
      assignment: "same",
      durations: { [`task-${shard}`]: Number(shard) + STEP },
    };
    writeFileSync(path.join(folder, "report.json"), JSON.stringify(report));
  }
};

const gateAfter = (result: string, sent: readonly string[]): Gate => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "verify-shards-"));
  const inside = (name: string): string => path.join(directory.path, name);
  sendReports(inside("reports"), sent);
  const env = {
    GITHUB_OUTPUT: inside("output"),
    VERIFY_RESULT: result,
    VERIFY_REPORTS: inside("reports"),
    VERIFY_DURATIONS: inside("durations.json"),
  };
  const script = path.join(import.meta.dirname, "verify-shards.ts");
  const { status, stderr } = spawnSync(process.execPath, [script], { encoding: "utf8", env });
  if (!isSaved(readFileSync(inside("output"), "utf8"))) {
    return { status, problems: linesOf(stderr), saved: NOTHING };
  }
  const saved: unknown = JSON.parse(readFileSync(inside("durations.json"), "utf8"));
  return { status, problems: linesOf(stderr), saved };
};

/** @hime5 ecosystems.test.verify-shards-gate.every-task */
const EVERY_TASK = { "task-0": 1, "task-1": 2, "task-2": 3, "task-3": 4 };

test("the next run splits by the durations of every shard", () => {
  expect(gateAfter("success", SHARDS)).toStrictEqual({
    status: EXIT_SUCCESS,
    problems: [],
    saved: EVERY_TASK,
  });
});

test("a shard that found something still hands its durations on", () => {
  const { status, saved } = gateAfter("failure", SHARDS);

  expect(status).toBe(EXIT_FAILURE);
  expect(saved).toStrictEqual(EVERY_TASK);
});

test("a run in which a shard broke leaves the durations of the last whole run the newest", () => {
  expect(gateAfter("failure", ["0", "1", "3"]).saved).toBe(NOTHING);
  expect(gateAfter("failure", []).saved).toBe(NOTHING);
});

test("names the shards without a report when a single one sent its report", () => {
  expect(gateAfter("failure", ["1"])).toStrictEqual({
    status: EXIT_FAILURE,
    problems: [
      "verify failed: the shard jobs ended with failure",
      "verify failed: 1 reports came from shards of counts 4",
      "verify failed: no report from shards 0, 2, 3",
    ],
    saved: NOTHING,
  });
});
