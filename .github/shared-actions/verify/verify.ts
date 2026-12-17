import { spawnSync } from "node:child_process";
import { hash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, env, field, isRecord, optionalEnv, run } from "#shared/runner.ts";

/** @hime5 ecosystems.verify.success */
const SUCCESS = 0;

/** @hime5 ecosystems.verify.none */
const NONE = 0;

/** @hime5 ecosystems.verify.single */
const SINGLE = 1;

/** @hime5 ecosystems.verify.decimal */
const DECIMAL = 10;

/** @hime5 ecosystems.verify.half */
const HALF = 2;

/** @hime5 ecosystems.verify.separator */
const SEPARATOR = "#";

/** @hime5 ecosystems.verify.sliced-task */
export const SLICED_TASK = "test";

/** @hime5 ecosystems.verify.planned-task */
export interface PlannedTask {
  readonly dependsOn: readonly string[];
  readonly durationMs: number;
  readonly runs: boolean;
}

/** @hime5 ecosystems.verify.plan */
export type Plan = Readonly<Record<string, PlannedTask>>;

/** @hime5 ecosystems.verify.durations */
export type Durations = Readonly<Record<string, number>>;

/** @hime5 ecosystems.verify.split */
export interface Split {
  readonly plan: Plan;
  readonly durations: Durations;
  readonly count: number;
  readonly verifyTask: string;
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

const readPlan = (verifyTask: string): Plan => {
  const plan = field(JSON.parse(run("vp", ["run", "--dry-run", "--json", verifyTask])), "plan");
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

export const closureOf = (plan: Plan, root: string): ReadonlySet<string> => {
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

const rootsOf = (plan: Plan, verifyTask: string): readonly string[] => [
  ...new Set(dependenciesOf(plan, verifyTask).flatMap((root) => expanded(plan, root))),
];

export const isSliced = (plan: Plan, verifyTask: string): boolean =>
  rootsOf(plan, verifyTask).includes(SLICED_TASK);

const weigher = (durations: Durations): ((task: string) => number) => {
  const fallback = median(Object.values(durations));
  return (task) => durations[task] ?? fallback;
};

const heaviestFirst = (
  plan: Plan,
  verifyTask: string,
  weightOf: (task: string) => number,
): readonly string[] =>
  rootsOf(plan, verifyTask)
    .filter((root) => root !== SLICED_TASK)
    .map((root) => ({
      root,
      weight: total([...closureOf(plan, root)].map((task) => weightOf(task))),
    }))
    .toSorted(
      (left, right) => right.weight - left.weight || left.root.localeCompare(right.root, "en"),
    )
    .map(({ root }) => root);

export const partition = ({
  plan,
  durations,
  count,
  verifyTask,
}: Split): readonly (readonly string[])[] => {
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
  for (const root of heaviestFirst(plan, verifyTask, weightOf)) {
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

export const minimalRoots = (plan: Plan, roots: readonly string[]): readonly string[] => {
  const entries = roots.map((root) => ({ root, closure: closureOf(plan, root) }));
  return roots.filter(
    (root) => !entries.some(({ root: other, closure }) => other !== root && closure.has(root)),
  );
};

/** @hime5 ecosystems.verify.slice */
export interface Slice {
  readonly index: number;
  readonly count: number;
}

export const slicedRun = ({ index, count }: Slice): readonly string[] => [
  "-w",
  SLICED_TASK,
  `--shard=${String(index + SINGLE)}/${String(count)}`,
];

const slicesOf = (plan: Plan, verifyTask: string, slice: Slice): readonly (readonly string[])[] => {
  if (!isSliced(plan, verifyTask)) {
    return [];
  }
  return [slicedRun(slice)];
};

const runAll = (
  plan: Plan,
  roots: readonly string[],
  sliced: readonly (readonly string[])[],
): boolean => {
  const minimal = minimalRoots(plan, roots);
  const results = [...groupRun(minimal), ...sliced].map((args) => passes(args));
  if (results.every(Boolean)) {
    return true;
  }
  const failed = [
    ...minimal.filter((root) => !passes(selectorOf(root))),
    ...sliced.filter((args) => !passes(args)).map((args) => args.join(" ")),
  ];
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

const measured = (verifyTask: string, roots: readonly string[]): Durations => {
  const after = readPlan(verifyTask);
  const tasks = new Set(roots.flatMap((root) => [...closureOf(after, root)]));
  return Object.fromEntries([...tasks].map((task) => [task, durationOf(after, task)]));
};

/** @hime5 ecosystems.verify.shard-run */
interface ShardRun {
  readonly index: number;
  readonly assignment: readonly (readonly string[])[];
  readonly verifyTask: string;
}

const report = ({ index, assignment, verifyTask }: ShardRun): void => {
  const file = env("VERIFY_SHARD_REPORT");
  const digest = hash("sha256", JSON.stringify(assignment));
  const durations = measured(verifyTask, assignment[index] ?? []);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({ shard: index, shards: assignment.length, assignment: digest, durations }),
  );
};

const verifyShard = (verifyTask: string, index: number, count: number): boolean => {
  const plan = readPlan(verifyTask);
  const durations = readDurations(env("VERIFY_DURATIONS"));
  const assignment = partition({ plan, durations, count, verifyTask });
  const roots = assignment[index] ?? [];
  const sliced = slicesOf(plan, verifyTask, { index, count });
  console.log(
    `shard ${String(index)} of ${String(count)} runs ${[...roots, ...sliced.map((args) => args.join(" "))].join(", ")}`,
  );
  const passed = runAll(plan, roots, sliced);
  report({ index, assignment, verifyTask });
  return passed;
};

const verifyWhole = (verifyTask: string): boolean => {
  if (passes([verifyTask])) {
    return true;
  }
  const plan = readPlan(verifyTask);
  return runAll(plan, rootsOf(plan, verifyTask), []);
};

const verify = (verifyTask: string, count: number): boolean => {
  if (count > SINGLE) {
    return verifyShard(verifyTask, Number.parseInt(env("VERIFY_SHARD"), DECIMAL), count);
  }
  return verifyWhole(verifyTask);
};

if (import.meta.main) {
  const passed = verify(
    env("VERIFY_TASK"),
    Number.parseInt(optionalEnv("VERIFY_SHARDS") ?? String(SINGLE), DECIMAL),
  );
  if (!passed) {
    process.exitCode = EXIT_FAILURE;
  }
}
