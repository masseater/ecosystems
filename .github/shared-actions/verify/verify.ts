import { spawn } from "node:child_process";
import { hash } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { EXIT_FAILURE, env, field, isRecord, optionalEnv, run } from "#shared/runner.ts";

import { admits, blocked, idleCoresBetween, ready, sampleCpu } from "./load-scheduler.ts";
import type { Board, CpuSample, TaskState } from "./load-scheduler.ts";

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

/** @hime5 ecosystems.verify.sample-ms */
const SAMPLE_MS = 1000;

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

/** @hime5 ecosystems.verify.scheduled-task */
export interface ScheduledTask {
  readonly id: string;
  readonly args: readonly string[];
}

const runnableClosure = (plan: Plan, root: string): readonly string[] =>
  [...closureOf(plan, root)].filter((id) => runsItself(plan, id));

/** @hime5 ecosystems.verify.shard-scope */
export interface ShardScope {
  readonly plan: Plan;
  readonly verifyTask: string;
  readonly roots: readonly string[];
  readonly slice?: Slice;
}

const argsOf = (id: string, slice: Slice | undefined): readonly string[] => {
  if (id === SLICED_TASK && slice !== undefined) {
    return slicedRun(slice);
  }
  return selectorOf(id);
};

const rootsWithTest = ({ plan, verifyTask, roots, slice }: ShardScope): readonly string[] => {
  if (slice === undefined || !isSliced(plan, verifyTask)) {
    return roots;
  }
  return [...roots, SLICED_TASK];
};

export const shardTasks = (scope: ShardScope): readonly ScheduledTask[] => {
  const ids = new Set(rootsWithTest(scope).flatMap((root) => runnableClosure(scope.plan, root)));
  return [...ids].map((id) => ({ id, args: argsOf(id, scope.slice) }));
};

const runnableDependencies = (plan: Plan, id: string): readonly string[] =>
  dependenciesOf(plan, id).flatMap((dependency) => expanded(plan, dependency));

const verdictOf = (passed: boolean): TaskState => {
  if (passed) {
    return "passed";
  }
  return "failed";
};

const outputOf = async ({ args }: ScheduledTask): Promise<{ passed: boolean; output: string }> => {
  const chunks: Buffer[] = [];
  const child = spawn("vp", ["run", "--ignore-depends-on", "--log", "grouped", ...args], {
    stdio: "pipe",
  });
  child.stdin.end();
  child.stdout.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });
  child.stderr.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });
  const closed: readonly unknown[] = await once(child, "close");
  return { passed: closed[NONE] === SUCCESS, output: Buffer.concat(chunks).toString("utf8") };
};

const boardOf = (
  plan: Plan,
  tasks: readonly ScheduledTask[],
  weightOf: (task: string) => number,
): Board => {
  const ids = new Set(tasks.map(({ id }) => id));
  return {
    dependsOn: new Map(
      tasks.map(({ id }) => [
        id,
        runnableDependencies(plan, id).filter((dependency) => ids.has(dependency)),
      ]),
    ),
    states: new Map<string, TaskState>(tasks.map(({ id }) => [id, "waiting"])),
    weightOf,
  };
};

const idsIn = (board: Board, wanted: TaskState): readonly string[] =>
  [...board.states].filter(([, state]) => state === wanted).map(([id]) => id);

const concluded = (board: Board): boolean => {
  const failed = idsIn(board, "failed");
  if (failed.length === NONE) {
    return true;
  }
  console.error(
    `verify failed: ${failed.join(", ")}. Not run because a task they depend on failed: ${idsIn(board, "skipped").join(", ")}`,
  );
  return false;
};

const runScheduled = async (
  plan: Plan,
  tasks: readonly ScheduledTask[],
  weightOf: (task: string) => number,
): Promise<boolean> => {
  const board = boardOf(plan, tasks, weightOf);
  const states = new Map(board.states);
  const live: Board = { ...board, states };
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const running = new Map<string, Promise<void>>();
  const launch = async (task: ScheduledTask): Promise<void> => {
    const { passed, output } = await outputOf(task);
    running.delete(task.id);
    states.set(task.id, verdictOf(passed));
    console.log(`::group::${task.id} ${verdictOf(passed)}\n${output}\n::endgroup::`);
  };
  const skipBlocked = (): void => {
    for (const id of idsIn(live, "waiting").filter((waiting) => blocked(live, waiting))) {
      states.set(id, "skipped");
    }
  };
  const step = async (before: CpuSample): Promise<void> => {
    skipBlocked();
    if (running.size === NONE && ready(live).length === NONE) {
      return;
    }
    await Promise.race([delay(SAMPLE_MS), ...running.values()]);
    const after = sampleCpu();
    const task = byId.get(ready(live)[NONE] ?? "");
    if (
      task !== undefined &&
      admits({ running: running.size, idleCores: idleCoresBetween(before, after) })
    ) {
      states.set(task.id, "running");
      running.set(task.id, launch(task));
    }
    await step(after);
  };
  await step(sampleCpu());
  return concluded(live);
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

const verifyShard = async (verifyTask: string, index: number, count: number): Promise<boolean> => {
  const plan = readPlan(verifyTask);
  const durations = readDurations(env("VERIFY_DURATIONS"));
  const assignment = partition({ plan, durations, count, verifyTask });
  const roots = assignment[index] ?? [];
  const tasks = shardTasks({ plan, verifyTask, roots, slice: { index, count } });
  console.log(
    `shard ${String(index)} of ${String(count)} runs ${tasks.map(({ args }) => args.join(" ")).join(", ")}`,
  );
  const passed = await runScheduled(plan, tasks, weigher(durations));
  report({ index, assignment, verifyTask });
  return passed;
};

const verifyWhole = (verifyTask: string): Promise<boolean> => {
  const plan = readPlan(verifyTask);
  const durations = readDurations(optionalEnv("VERIFY_DURATIONS") ?? "");
  return runScheduled(
    plan,
    shardTasks({ plan, verifyTask, roots: rootsOf(plan, verifyTask) }),
    weigher(durations),
  );
};

const verify = (verifyTask: string, count: number): Promise<boolean> => {
  if (count > SINGLE) {
    return verifyShard(verifyTask, Number.parseInt(env("VERIFY_SHARD"), DECIMAL), count);
  }
  return verifyWhole(verifyTask);
};

if (import.meta.main) {
  const passed = await verify(
    env("VERIFY_TASK"),
    Number.parseInt(optionalEnv("VERIFY_SHARDS") ?? String(SINGLE), DECIMAL),
  );
  if (!passed) {
    process.exitCode = EXIT_FAILURE;
  }
}
