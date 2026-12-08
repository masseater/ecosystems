import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, env, field, isRecord, optionalEnv, run } from "../shared/runner.ts";

/**
 * Exit status of a process that passed.
 * @hime5 ecosystems.verify.success
 */
const SUCCESS = 0;

/**
 * Zero, used as an empty duration, a starting sum and a slice start.
 * @hime5 ecosystems.verify.none
 */
const NONE = 0;

/**
 * One shard, the default when sharding is off, and the fallback weight of an unknown task.
 * @hime5 ecosystems.verify.single
 */
const SINGLE = 1;

/**
 * Radix for parsing shard numbers from the environment.
 * @hime5 ecosystems.verify.decimal
 */
const DECIMAL = 10;

/**
 * Divisor that finds the middle of a sorted list for the median.
 * @hime5 ecosystems.verify.half
 */
const HALF = 2;

/**
 * Character between a package and its task name in a vp task id.
 * @hime5 ecosystems.verify.separator
 */
const SEPARATOR = "#";

/**
 * Name of the root task to run, taken from the action's input.
 * @hime5 ecosystems.verify.verify-task
 */
const VERIFY = env("VERIFY_TASK");

/**
 * A task in the vp dry-run plan with its dependencies, its last duration and whether it runs a
 * command itself.
 */
interface PlannedTask {
  readonly dependsOn: readonly string[];
  readonly durationMs: number;
  readonly runs: boolean;
}

/** Every task of the dry-run plan by id. */
type Plan = Readonly<Record<string, PlannedTask>>;

/** Measured run time in milliseconds of each task id. */
type Durations = Readonly<Record<string, number>>;

/** What the tasks are divided by: the plan, past durations and the shard count. */
interface Split {
  readonly plan: Plan;
  readonly durations: Durations;
  readonly count: number;
}

/** Runs vp with grouped logs and tells whether it succeeded. */
const passes = (args: readonly string[]): boolean =>
  spawnSync("vp", ["run", "--log", "grouped", ...args], { stdio: "inherit" }).status === SUCCESS;

/** Sums a list of numbers. */
const total = (values: readonly number[]): number => {
  let sum = NONE;
  for (const value of values) {
    sum += value;
  }
  return sum;
};

/** Keeps the string items of a value that may be an array. */
const strings = (value: unknown): readonly string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
};

/** Keeps the numeric entries of a parsed JSON object as task durations. */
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

/** Reads a key of a value when it is an object. */
const at = (value: unknown, key: string): unknown => {
  if (!isRecord(value)) {
    return undefined;
  }
  return value[key];
};

/** Duration recorded in a cache baseline, or zero when there is none. */
const baselineDurationOf = (baseline: unknown): number => {
  const duration = at(baseline, "durationMs");
  if (typeof duration !== "number") {
    return NONE;
  }
  return duration;
};

/** Duration of a step's cached baseline run. */
const baselineOf = (step: unknown): number => baselineDurationOf(at(at(step, "cache"), "baseline"));

/**
 * Turns a raw task of the dry-run JSON into its dependencies, total duration and whether it runs
 * anything.
 */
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

/** Asks vp for the dry-run plan of the root task. */
const readPlan = (): Plan => {
  const plan = field(JSON.parse(run("vp", ["run", "--dry-run", "--json", VERIFY])), "plan");
  if (!isRecord(plan)) {
    return {};
  }
  return Object.fromEntries(Object.entries(plan).map(([id, task]) => [id, plannedTaskOf(task)]));
};

/** Lists the tasks a task depends on in the plan. */
const dependenciesOf = (plan: Plan, id: string): readonly string[] => {
  const task = plan[id];
  if (task === undefined) {
    return [];
  }
  return task.dependsOn;
};

/** Collects a task and everything it depends on transitively. */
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

/** Takes the package directory part of a task id. */
const packageOf = (id: string): string => id.slice(NONE, id.lastIndexOf(SEPARATOR));

/** Takes the task name part of a task id. */
const taskOf = (id: string): string => id.slice(id.lastIndexOf(SEPARATOR) + SINGLE);

/** Builds the vp arguments that run exactly one task, at the root or in its package. */
const selectorOf = (id: string): readonly string[] => {
  if (!id.includes(SEPARATOR)) {
    return ["-w", id];
  }
  return ["--filter", `{./${packageOf(id)}}`, taskOf(id)];
};

/** Loads past task durations from a file, or none when it is missing. */
const readDurations = (file: string): Durations => {
  if (!existsSync(file)) {
    return {};
  }
  return numbers(JSON.parse(readFileSync(file, "utf8")));
};

/** Middle duration, used as the weight of tasks never measured. */
const median = (values: readonly number[]): number => {
  const sorted = Float64Array.from(values).toSorted();
  return sorted[Math.floor(sorted.length / HALF)] ?? SINGLE;
};

/** Tells whether a task runs a command rather than only grouping dependencies. */
const runsItself = (plan: Plan, id: string): boolean => {
  const task = plan[id];
  return task === undefined || task.runs;
};

/** Replaces grouping tasks with the tasks under them that run commands. */
const expanded = (plan: Plan, id: string): readonly string[] => {
  if (runsItself(plan, id)) {
    return [id];
  }
  return dependenciesOf(plan, id).flatMap((dependency) => expanded(plan, dependency));
};

/** Lists the distinct runnable tasks under the root task, the units divided between shards. */
const rootsOf = (plan: Plan): readonly string[] => [
  ...new Set(dependenciesOf(plan, VERIFY).flatMap((root) => expanded(plan, root))),
];

/** Gives each task its past duration, falling back to the median. */
const weigher = (durations: Durations): ((task: string) => number) => {
  const fallback = median(Object.values(durations));
  return (task) => durations[task] ?? fallback;
};

/** Orders the runnable roots by the total duration of what they pull in, heaviest first. */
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

/**
 * Assigns roots to shards greedily so each shard's load stays balanced and shared tasks count once.
 */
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

/** Builds one vp invocation that runs a task in several packages. */
const argsOf = (task: string, members: readonly string[]): readonly string[] => [
  ...members.flatMap((member) => ["--filter", `{./${packageOf(member)}}`]),
  task,
];

/** Groups roots by task name so each task runs in one vp invocation across its packages. */
const groupRun = (roots: readonly string[]): readonly (readonly string[])[] => {
  const inPackages = Map.groupBy(
    roots.filter((root) => root.includes(SEPARATOR)),
    taskOf,
  );
  const atRoot = roots.filter((root) => !root.includes(SEPARATOR)).map((root) => ["-w", root]);
  const filtered = [...inPackages].map(([task, members]) => argsOf(task, members));
  return [...filtered, ...atRoot];
};

/** Runs the roots in groups and, on failure, reruns each alone to report which failed. */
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

/** Last duration of a task in the plan, or zero when it is not there. */
const durationOf = (plan: Plan, task: string): number => {
  const planned = plan[task];
  if (planned === undefined) {
    return NONE;
  }
  return planned.durationMs;
};

/** Reads the durations of every task a shard ran from the plan after the run. */
const measured = (roots: readonly string[]): Durations => {
  const after = readPlan();
  const tasks = new Set(roots.flatMap((root) => [...closureOf(after, root)]));
  return Object.fromEntries([...tasks].map((task) => [task, durationOf(after, task)]));
};

/** One shard's position and the assignment of every shard. */
interface ShardRun {
  readonly index: number;
  readonly assignment: readonly (readonly string[])[];
}

/** Writes the shard's measured durations and a hash of the assignment for later balancing. */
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

/** Runs the share of tasks assigned to one shard and reports their durations. */
const verifyShard = (index: number, count: number): boolean => {
  const durations = readDurations(env("VERIFY_DURATIONS"));
  const assignment = partition({ plan: readPlan(), durations, count });
  const roots = assignment[index] ?? [];
  console.log(`shard ${String(index)} of ${String(count)} runs ${roots.join(", ")}`);
  const passed = runAll(roots);
  report({ index, assignment });
  return passed;
};

/** Runs the whole root task, falling back to running its parts one by one to find the failures. */
const verifyWhole = (): boolean => passes([VERIFY]) || runAll(rootsOf(readPlan()));

/** Runs either one shard or the whole verification, depending on the shard count. */
const verify = (count: number): boolean => {
  if (count > SINGLE) {
    return verifyShard(Number.parseInt(env("VERIFY_SHARD"), DECIMAL), count);
  }
  return verifyWhole();
};

/**
 * Outcome of the verification that sets the process exit code.
 * @hime5 ecosystems.verify.passed
 */
const passed = verify(Number.parseInt(optionalEnv("VERIFY_SHARDS") ?? String(SINGLE), DECIMAL));
if (!passed) {
  process.exitCode = EXIT_FAILURE;
}
