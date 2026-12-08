import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import type { Position } from "#/config/index.ts";
import { findCycle } from "#/presets/check-workflows/cycle.ts";
import type { Cycle } from "#/presets/check-workflows/cycle.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { Job } from "#/presets/workflow/index.ts";
import { describePosition } from "#/presets/yaml/index.ts";

/**
 * A job in the dependency graph, with its lowercased id, the jobs it waits for and where it is
 * declared.
 */
interface Node {
  readonly id: string;
  readonly needs: readonly string[];
  readonly position: Position;
}

/**
 * Tells whether one source position comes earlier in the file than another, so a cycle is reported
 * at its first job.
 */
const isBefore = (left: Position, right: Position): boolean =>
  left.line < right.line || (left.line === right.line && left.column < right.column);

/**
 * Collects the lowercased job ids a job waits for, reporting each id repeated in its needs since
 * job ids ignore case.
 */
const uniqueNeeds = (fail: Fail, job: Job): readonly string[] => {
  const needs: string[] = [];
  for (const need of job.needs) {
    const id = Str.toLowerCase(need.value);
    if (Arr.contains(needs, id)) {
      fail(
        need,
        `job ID ${quote(need.value)} duplicates in "needs" section. note that job ID is case insensitive`,
      );
    } else if (Str.isNonEmpty(id)) {
      needs.push(id);
    }
  }
  return needs;
};

/**
 * Picks the job of a dependency cycle declared first in the file, where the cycle report starts.
 */
const startOf = (nodes: readonly Node[], cycle: Cycle): number => {
  let start = cycle.from;
  for (const node of cycle.members) {
    if (isBefore(Arr.getUnsafe(nodes, node).position, Arr.getUnsafe(nodes, start).position)) {
      start = node;
    }
  }
  return start;
};

/** Builds the position and text of a cyclic needs report, listing the job ids around the cycle. */
const cycleMessage = (nodes: readonly Node[], cycle: Cycle): readonly [Position, string] => {
  const start = startOf(nodes, cycle);
  const idOf = (node: number): string => quote(Arr.getUnsafe(nodes, node).id);
  const path = [idOf(start)];
  for (let next = cycle.next(start); ; next = cycle.next(next)) {
    path.push(idOf(next));
    if (next === start) {
      break;
    }
  }
  return [
    Arr.getUnsafe(nodes, start).position,
    `cyclic dependencies in "needs" job configurations are detected. detected cycle is ${Arr.join(path, " -> ")}`,
  ];
};

/**
 * Turns the needs of one job into graph indexes, reporting every needed job missing from the
 * workflow.
 */
const targetsOf =
  (fail: Fail, lookup: (dep: string) => Option.Option<number>) =>
  (node: Node): Option.Option<readonly number[]> => {
    const missing = pipe(
      node.needs,
      Arr.filter((dep) => Option.isNone(lookup(dep))),
    );
    for (const dep of missing) {
      fail(
        node.position,
        `job ${quote(node.id)} needs job ${quote(dep)} which does not exist in this workflow`,
      );
    }
    return Option.liftPredicate(
      pipe(
        node.needs,
        Arr.flatMap((dep) => Option.toArray(lookup(dep))),
      ),
      () => Arr.isReadonlyArrayEmpty(missing),
    );
  };

/**
 * Builds the whole needs graph as index lists, or nothing when any job needs a job that does not
 * exist.
 */
const resolve = (
  fail: Fail,
  nodes: readonly Node[],
  lookup: (dep: string) => Option.Option<number>,
): Option.Option<readonly (readonly number[])[]> => {
  const graph = pipe(
    nodes,
    Arr.map((node) => targetsOf(fail, lookup)(node)),
  );
  return Option.all(graph);
};

/**
 * Actionlint check that reports duplicated, missing and cyclic job dependencies in the needs
 * section.
 * @hime5 fu4.check-job-needs.rule
 */
export const jobNeeds = workflowRule({
  description: "Reports duplicated, missing and cyclic job dependencies in needs",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-job-deps",
  visitor: (fail): Visitor => {
    const nodes: Node[] = [];
    const index = new Map<string, number>();
    return {
      ...NOOP,
      jobPre: (job): void => {
        const needs = uniqueNeeds(fail, job);
        const id = Str.toLowerCase(job.id.value);
        if (Str.isEmpty(id)) {
          return;
        }
        for (const previous of Option.toArray(Option.fromNullishOr(index.get(id)))) {
          fail(
            job,
            `job ID ${quote(job.id.value)} duplicates. previously defined at ${describePosition(Arr.getUnsafe(nodes, previous).position)}. note that job ID is case insensitive`,
          );
        }
        index.set(id, nodes.length);
        nodes.push({ id, needs, position: job.id });
      },
      workflowPost: (): void => {
        const order = pipe(
          Arr.sort(
            [...index.entries()],
            Order.mapInput(Order.String, ([key]: readonly [string, number]) => key),
          ),
          Arr.map(([, node]) => node),
        );
        const cycle = pipe(
          resolve(fail, nodes, (dep) => Option.fromNullishOr(index.get(dep))),
          Option.flatMap((graph) => findCycle(graph)(order)),
        );
        for (const found of Option.toArray(cycle)) {
          const [position, message] = cycleMessage(nodes, found);
          fail(position, message);
        }
      },
    };
  },
});
