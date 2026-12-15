import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { array, boolean, constant, integer, record, subarray, tuple } from "fast-check";
import type { Arbitrary } from "fast-check";
import { expect, test } from "vite-plus/test";

import { SLICED_TASK, closureOf, isSliced, minimalRoots, partition, slicedRun } from "./verify.ts";
import type { Durations, Plan, PlannedTask } from "./verify.ts";

/** @hime5 ecosystems.test.verify.runs */
const RUNS = 100;

/** @hime5 ecosystems.test.verify.zero */
const ZERO = 0;

/** @hime5 ecosystems.test.verify.one */
const ONE = 1;

/** @hime5 ecosystems.test.verify.even */
const EVEN = 2;

/** @hime5 ecosystems.test.verify.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 ecosystems.test.verify.max-tasks */
const MAX_TASKS = 10;

/** @hime5 ecosystems.test.verify.max-shards */
const MAX_SHARDS = 8;

/** @hime5 ecosystems.test.verify.max-duration */
const MAX_DURATION = 5000;

/** @hime5 ecosystems.test.verify.slices */
const SLICES = 3;

/** @hime5 ecosystems.test.verify.verify-task */
const VERIFY_TASK = "verify";

/** @hime5 ecosystems.test.verify.authority */
const AUTHORITY =
  ".github/shared-actions/verify/action.yml and masseater/masseater.dev#2281 Section 4";

/** @hime5 ecosystems.test.verify.dag-case */
interface DagCase {
  readonly plan: Plan;
  readonly durations: Durations;
  readonly count: number;
}

/** @hime5 ecosystems.test.verify.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 ecosystems.test.verify.shard-audit */
interface ShardAudit {
  readonly covered: readonly string[];
  readonly minimalSubsetValid: boolean;
  readonly minimalAntichainValid: boolean;
}

const taskName = (index: number): string => {
  if (index === ONE) {
    return SLICED_TASK;
  }
  if (index % EVEN === ZERO) {
    return `libs/pkg-${String(index)}#check`;
  }
  return `root-task-${String(index)}`;
};

const buildDurations = (recorded: readonly string[], values: readonly number[]): Durations => {
  const entries: [string, number][] = [];
  for (const [index, name] of recorded.entries()) {
    const value = values[index];
    if (value !== undefined) {
      entries.push([name, value]);
    }
  }
  return Object.fromEntries(entries);
};

/** @hime5 ecosystems.test.verify.dag-arb */
const dagArb: Arbitrary<DagCase> = record({
  taskCount: integer({ min: ZERO, max: MAX_TASKS }),
  count: integer({ min: ONE, max: MAX_SHARDS }),
}).chain(({ taskCount, count }) => {
  const names = Array.from({ length: taskCount }, (_slot, index) => taskName(index));
  const nodeSpecs = names.map((name, index) => {
    const later = names.slice(index + ONE);
    return record({
      name: constant(name),
      runs: boolean(),
      durationMs: integer({ min: ZERO, max: MAX_DURATION }),
      dependsOn: subarray(later),
    });
  });
  return record({
    nodes: tuple(...nodeSpecs),
    verifyDeps: subarray(names),
    recordedDurations: subarray(names),
    durationValues: array(integer({ min: ONE, max: MAX_DURATION }), {
      minLength: taskCount,
      maxLength: taskCount,
    }),
  }).map(({ nodes, verifyDeps, recordedDurations, durationValues }) => {
    const entries: [string, PlannedTask][] = [
      [VERIFY_TASK, { dependsOn: verifyDeps, durationMs: ZERO, runs: false }],
      ...nodes.map((node): [string, PlannedTask] => [
        node.name,
        { dependsOn: node.dependsOn, durationMs: node.durationMs, runs: node.runs },
      ]),
    ];
    return {
      plan: Object.fromEntries(entries),
      durations: buildDurations(recordedDurations, durationValues),
      count,
    };
  });
});

const unvisitedDeps = (
  plan: Plan,
  current: string,
  visited: ReadonlySet<string>,
): readonly string[] => {
  const task = plan[current];
  if (task === undefined) {
    return [];
  }
  return task.dependsOn.filter((dep) => !visited.has(dep));
};

const reachableFrom = (plan: Plan, starts: readonly string[]): ReadonlySet<string> => {
  const visited = new Set<string>();
  const queue = [...starts];
  for (let head = ZERO; head < queue.length; head += ONE) {
    const current = queue[head];
    if (current !== undefined && !visited.has(current)) {
      visited.add(current);
      queue.push(...unvisitedDeps(plan, current, visited));
    }
  }
  return visited;
};

const collectExecutable = (
  plan: Plan,
  id: string,
  seenNonRunning: ReadonlySet<string>,
): readonly string[] => {
  const task = plan[id];
  if (task === undefined || task.runs) {
    return [id];
  }
  if (seenNonRunning.has(id)) {
    return [];
  }
  const nextSeen = new Set([...seenNonRunning, id]);
  return task.dependsOn.flatMap((dep) => collectExecutable(plan, dep, nextSeen));
};

const specExecutableRoots = (plan: Plan, verifyTask: string): readonly string[] => {
  const rootTask = plan[verifyTask];
  if (rootTask === undefined) {
    return [];
  }
  const empty = new Set<string>();
  const collected = rootTask.dependsOn.flatMap((dep) => collectExecutable(plan, dep, empty));
  return [...new Set(collected)].toSorted();
};

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const combineVerdicts = (verdicts: readonly Verdict[]): Verdict => {
  for (const verdict of verdicts) {
    if (verdict.kind === "violation") {
      return verdict;
    }
  }
  return pass;
};

const hasClosureOverlap = (
  minimal: readonly string[],
  root: string,
  closure: ReadonlySet<string>,
): boolean => minimal.some((other) => other !== root && closure.has(other));

const auditShard = (plan: Plan, shardRoots: readonly string[]): ShardAudit => {
  const shardSet = new Set(shardRoots);
  const minimal = minimalRoots(plan, shardRoots);
  const closures = minimal.map((root) => ({ root, closure: closureOf(plan, root) }));
  return {
    covered: closures.flatMap(({ closure }) => [...closure]),
    minimalSubsetValid: minimal.every((root) => shardSet.has(root)),
    minimalAntichainValid: closures.every(
      ({ root, closure }) => !hasClosureOverlap(minimal, root, closure),
    ),
  };
};

const slicedClosure = (plan: Plan, sliced: boolean): ReadonlySet<string> => {
  if (!sliced) {
    return new Set();
  }
  return closureOf(plan, SLICED_TASK);
};

const auditAllShards = (
  plan: Plan,
  shards: readonly (readonly string[])[],
  sliced: boolean,
): ShardAudit => {
  const coveredSet = new Set<string>(slicedClosure(plan, sliced));
  let minimalSubsetValid = true;
  let minimalAntichainValid = true;
  for (const shardRoots of shards) {
    const result = auditShard(plan, shardRoots);
    for (const task of result.covered) {
      coveredSet.add(task);
    }
    minimalSubsetValid &&= result.minimalSubsetValid;
    minimalAntichainValid &&= result.minimalAntichainValid;
  }
  return { covered: [...coveredSet].toSorted(), minimalSubsetValid, minimalAntichainValid };
};

oracleProperty({
  id: "verify.partition-and-minimal-roots-coverage",
  owns: [
    ".github/shared-actions/verify/verify.ts#partition",
    ".github/shared-actions/verify/verify.ts#minimalRoots",
    ".github/shared-actions/verify/verify.ts#closureOf",
  ],
  law: {
    statement:
      "For any acyclic task DAG, duration map, and shard count >= 1, partition assigns every executable root except the sliced test task to exactly one shard, every shard runs its slice of the test task, and running minimalRoots per shard together with the test task covers 100% of reachable tasks with zero omissions while keeping each shard's minimal roots an antichain.",
    authority: AUTHORITY,
    limits: "Assumes an acyclic task dependency graph (DAG) with finite non-negative durations.",
  },
  histories: {
    arbitrary: dagArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const executable = specExecutableRoots(plan.plan, VERIFY_TASK);
    const roots = executable.filter((root) => root !== SLICED_TASK);
    const covered = [...reachableFrom(plan.plan, executable)].toSorted();
    return {
      shardCount: plan.count,
      totalAssignedCount: roots.length,
      assignedRootsSorted: roots,
      coveredByMinimalRoots: covered,
      minimalSubsetValid: true,
      minimalAntichainValid: true,
    };
  },
  driver: (plan, observe) => {
    const shards = partition({
      plan: plan.plan,
      durations: plan.durations,
      count: plan.count,
      verifyTask: VERIFY_TASK,
    });
    const flatRoots = shards.flat();
    const sliced = isSliced(plan.plan, VERIFY_TASK);
    const audit = auditAllShards(plan.plan, shards, sliced);
    observe("shardCount", shards.length);
    observe("totalAssignedCount", flatRoots.length);
    observe("assignedRootsSorted", [...new Set(flatRoots)].toSorted());
    observe("coveredByMinimalRoots", audit.covered);
    observe("minimalSubsetValid", audit.minimalSubsetValid);
    observe("minimalAntichainValid", audit.minimalAntichainValid);
  },
  check: (_plan, observations, expected) =>
    combineVerdicts([
      checkField({
        observations,
        checkpoint: "shardCount",
        law: "exact shard count",
        expected: expected.shardCount,
      }),
      checkField({
        observations,
        checkpoint: "totalAssignedCount",
        law: "no duplicate root assignments across shards",
        expected: expected.totalAssignedCount,
      }),
      checkField({
        observations,
        checkpoint: "assignedRootsSorted",
        law: "100% of executable roots assigned with zero omissions",
        expected: expected.assignedRootsSorted,
      }),
      checkField({
        observations,
        checkpoint: "coveredByMinimalRoots",
        law: "minimalRoots per shard covers 100% of reachable tasks",
        expected: expected.coveredByMinimalRoots,
      }),
      checkField({
        observations,
        checkpoint: "minimalSubsetValid",
        law: "minimalRoots only returns roots from the shard",
        expected: expected.minimalSubsetValid,
      }),
      checkField({
        observations,
        checkpoint: "minimalAntichainValid",
        law: "minimalRoots forms an antichain within each shard",
        expected: expected.minimalAntichainValid,
      }),
    ]),
});

test("every shard runs its own slice of the test task, and the slices cover all of them", () => {
  const slices = Array.from({ length: SLICES }, (_slot, index) =>
    slicedRun({ index, count: SLICES }),
  );

  expect(slices).toStrictEqual([
    ["-w", "test", "--shard=1/3"],
    ["-w", "test", "--shard=2/3"],
    ["-w", "test", "--shard=3/3"],
  ]);
});
