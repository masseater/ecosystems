import { availableParallelism, cpus } from "node:os";

/** @hime5 ecosystems.load-scheduler.none */
const NONE = 0;

/** @hime5 ecosystems.load-scheduler.one-core */
const ONE_CORE = 1;

/** @hime5 ecosystems.load-scheduler.task-state */
export type TaskState = "waiting" | "running" | "passed" | "failed" | "skipped";

/** @hime5 ecosystems.load-scheduler.board */
export interface Board {
  readonly dependsOn: ReadonlyMap<string, readonly string[]>;
  readonly states: ReadonlyMap<string, TaskState>;
  readonly weightOf: (task: string) => number;
}

/** @hime5 ecosystems.load-scheduler.cpu-sample */
export interface CpuSample {
  readonly idle: number;
  readonly total: number;
}

/** @hime5 ecosystems.load-scheduler.load */
export interface Load {
  readonly running: number;
  readonly idleCores: number;
}

const stateOf = (board: Board, task: string): TaskState => board.states.get(task) ?? "passed";

const dependenciesOf = (board: Board, task: string): readonly string[] =>
  board.dependsOn.get(task) ?? [];

export const blocked = (board: Board, task: string): boolean =>
  dependenciesOf(board, task).some((dependency) => {
    const state = stateOf(board, dependency);
    return state === "failed" || state === "skipped";
  });

export const ready = (board: Board): readonly string[] =>
  [...board.states]
    .filter(
      ([task, state]) =>
        state === "waiting" &&
        dependenciesOf(board, task).every((dependency) => stateOf(board, dependency) === "passed"),
    )
    .map(([task]) => task)
    .toSorted(
      (left, right) =>
        board.weightOf(right) - board.weightOf(left) || left.localeCompare(right, "en"),
    );

export const admits = ({ running, idleCores }: Load): boolean =>
  running === NONE || idleCores >= ONE_CORE;

export const sampleCpu = (): CpuSample => {
  let idle = NONE;
  let total = NONE;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.idle + times.user + times.nice + times.sys + times.irq;
  }
  return { idle, total };
};

export const idleCoresBetween = (before: CpuSample, after: CpuSample): number => {
  const total = after.total - before.total;
  if (total <= NONE) {
    return NONE;
  }
  return (availableParallelism() * (after.idle - before.idle)) / total;
};
