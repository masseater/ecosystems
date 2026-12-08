import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, env, field, isRecord, optionalEnv, run } from "../shared/runner.ts";

/** @hime5 ecosystems.verify.success Exit status of a process that passed. */
const SUCCESS = 0;

/** @hime5 ecosystems.verify.none Zero, used as an empty duration, a starting sum and a slice start. */
const NONE = 0;

/** @hime5 ecosystems.verify.single One shard, the default when sharding is off, and the fallback weight of an unknown task. */
const SINGLE = 1;

/** @hime5 ecosystems.verify.decimal Radix for parsing shard numbers from the environment. */
const DECIMAL = 10;

/** @hime5 ecosystems.verify.half Divisor that finds the middle of a sorted list for the median. */
const HALF = 2;

/** @hime5 ecosystems.verify.separator Character between a package and its task name in a vp task id. */
const SEPARATOR = "#";

/** @hime5 ecosystems.verify.verify-task Name of the root task to run, taken from the action's input. */
const VERIFY = env("VERIFY_TASK");

interface PlannedTask {
  readonly dependsOn: readonly string[];
  readonly durationMs: number;
  readonly runs: boolean;
}

type Plan = Readonly<Record<string, PlannedTask>>;

type Durations = Readonly<Record<string, number>>;

interface Split {
  readonly plan: Plan;
  readonly durations: Durations;
  readonly count: number;
}

const passes = (args: readonly string[]): boolean =>
  spawnSync("vp", ["run", "--log", "grouped", ...args], { stdio: "inherit" }).status === SUCCESS;

const total = (values: readonly number[]): number => {
  let sum = NONE;
  for (const value of values) {
    sum += value;
  }
  return sum;
};

const strings = (value: unknown): readonly string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
};

const numbers = (value: unknown): Durations => {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[SINGLE] === "number",
    ),
  );
};

const at = (value: unknown, key: string): unknown => {
  if (!isRecord(value)) {
    return undefined;
  }
  return value[key];
};

const baselineDurationOf = (baseline: unknown): number => {
  const duration = at(baseline, "durationMs");
  if (typeof duration !== "number") {
    return NONE;
  }
  return duration;
};

const baselineOf = (step: unknown): number => baselineDurationOf(at(at(step, "cache"), "baseline"));

const plannedTaskOf = (task: unknown): PlannedTask => {
  if (!isRecord(task)) {
    return { dependsOn: [], durationMs: NONE, runs: true };
  }
  const { steps, dependsOn } = task;
  if (!Array.isArray(steps)) {
    return { dependsOn: strings(dependsOn), durationMs: NONE, runs: true };
  }
  return {
    dependsOn: strings(dependsOn),
    durationMs: total(steps.map((step) => baselineOf(step))),
    runs: steps.length > NONE,
  };
};

const readPlan = (): Plan => {
  const plan = field(JSON.parse(run("vp", ["run", "--dry-run", "--json", VERIFY])), "plan");
  if (!isRecord(plan)) {
    return {};
  }
  return Object.fromEntries(Object.entries(plan).map(([id, task]) => [id, plannedTaskOf(task)]));
};

const dependenciesOf = (plan: Plan, id: string): readonly string[] => {
  const task = plan[id];
  if (task === undefined) {
    return [];
  }
  return task.dependsOn;
};

const closureOf = (plan: Plan, root: string): ReadonlySet<string> => {
  const seen = new Set<string>();
  const pending = [root];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (!seen.has(id)) {
      seen.add(id);
      pending.push(...dependenciesOf(plan, id));
    }
  }
  return seen;
};

const packageOf = (id: string): string => id.slice(NONE, id.lastIndexOf(SEPARATOR));

const taskOf = (id: string): string => id.slice(id.lastIndexOf(SEPARATOR) + SINGLE);

const selectorOf = (id: string): readonly string[] => {
  if (!id.includes(SEPARATOR)) {
    return ["-w", id];
  }
  return ["--filter", `{./${packageOf(id)}}`, taskOf(id)];
};

const readDurations = (file: string): Durations => {
  if (!existsSync(file)) {
    return {};
  }
  return numbers(JSON.parse(readFileSync(file, "utf8")));
};

const median = (values: readonly number[]): number => {
  const sorted = Float64Array.from(values).toSorted();
  return sorted[Math.floor(sorted.length / HALF)] ?? SINGLE;
};

const runsItself = (plan: Plan, id: string): boolean => {
  const task = plan[id];
  return task === undefined || task.runs;
};

const expanded = (plan: Plan, id: string): readonly string[] => {
  if (runsItself(plan, id)) {
    return [id];
  }
  return dependenciesOf(plan, id).flatMap((dependency) => expanded(plan, dependency));
};

const rootsOf = (plan: Plan): readonly string[] => [
  ...new Set(dependenciesOf(plan, VERIFY).flatMap((root) => expanded(plan, root))),
];

const weigher = (durations: Durations): ((task: string) => number) => {
  const fallback = median(Object.values(durations));
  return (task) => durations[task] ?? fallback;
};

const heaviestFirst = (plan: Plan, weightOf: (task: string) => number): readonly string[] =>
  rootsOf(plan)
    .map((root) => ({
      root,
      weight: total([...closureOf(plan, root)].map((task) => weightOf(task))),
    }))
    .toSorted(
      (left, right) => right.weight - left.weight || left.root.localeCompare(right.root, "en"),
    )
    .map(({ root }) => root);

const partition = ({ plan, durations, count }: Split): readonly (readonly string[])[] => {
  const weightOf = weigher(durations);
  const shards = Array.from({ length: count }, () => ({
    roots: new Array<string>(),
    tasks: new Set<string>(),
    load: NONE,
  }));
  const place = (root: string): void => {
    const [lightest] = shards.toSorted((left, right) => left.load - right.load);
    if (lightest === undefined) {
      return;
    }
    lightest.roots.push(root);
    for (const task of closureOf(plan, root)) {
      if (!lightest.tasks.has(task)) {
        lightest.tasks.add(task);
        lightest.load += weightOf(task);
      }
    }
  };
  for (const root of heaviestFirst(plan, weightOf)) {
    place(root);
  }
  return shards.map((shard) => shard.roots.toSorted());
};

const argsOf = (task: string, members: readonly string[]): readonly string[] => [
  ...members.flatMap((member) => ["--filter", `{./${packageOf(member)}}`]),
  task,
];

const groupRun = (roots: readonly string[]): readonly (readonly string[])[] => {
  const inPackages = Map.groupBy(
    roots.filter((root) => root.includes(SEPARATOR)),
    taskOf,
  );
  const atRoot = roots.filter((root) => !root.includes(SEPARATOR)).map((root) => ["-w", root]);
  const filtered = [...inPackages].map(([task, members]) => argsOf(task, members));
  return [...filtered, ...atRoot];
};

const runAll = (roots: readonly string[]): boolean => {
  const results = groupRun(roots).map((args) => passes(args));
  if (results.every(Boolean)) {
    return true;
  }
  const failed = roots.filter((root) => !passes(selectorOf(root)));
  console.error(
    `verify failed. Tasks that still fail when each runs on its own: ${failed.join(", ")}`,
  );
  return false;
};

const durationOf = (plan: Plan, task: string): number => {
  const planned = plan[task];
  if (planned === undefined) {
    return NONE;
  }
  return planned.durationMs;
};

const measured = (roots: readonly string[]): Durations => {
  const after = readPlan();
  const tasks = new Set(roots.flatMap((root) => [...closureOf(after, root)]));
  return Object.fromEntries([...tasks].map((task) => [task, durationOf(after, task)]));
};

interface ShardRun {
  readonly index: number;
  readonly assignment: readonly (readonly string[])[];
}

const report = ({ index, assignment }: ShardRun): void => {
  const file = env("VERIFY_SHARD_REPORT");
  const hash = createHash("sha256").update(JSON.stringify(assignment)).digest("hex");
  const durations = measured(assignment[index] ?? []);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({ shard: index, shards: assignment.length, assignment: hash, durations }),
  );
};

const verifyShard = (index: number, count: number): boolean => {
  const durations = readDurations(env("VERIFY_DURATIONS"));
  const assignment = partition({ plan: readPlan(), durations, count });
  const roots = assignment[index] ?? [];
  console.log(`shard ${String(index)} of ${String(count)} runs ${roots.join(", ")}`);
  const passed = runAll(roots);
  report({ index, assignment });
  return passed;
};

const verifyWhole = (): boolean => passes([VERIFY]) || runAll(rootsOf(readPlan()));

const verify = (count: number): boolean => {
  if (count > SINGLE) {
    return verifyShard(Number.parseInt(env("VERIFY_SHARD"), DECIMAL), count);
  }
  return verifyWhole();
};

/** @hime5 ecosystems.verify.passed Outcome of the verification that sets the process exit code. */
const passed = verify(Number.parseInt(optionalEnv("VERIFY_SHARDS") ?? String(SINGLE), DECIMAL));
if (!passed) {
  process.exitCode = EXIT_FAILURE;
}
