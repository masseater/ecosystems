import { expect, test } from "vite-plus/test";

import { admits, blocked, ready } from "./load-scheduler.ts";
import type { Board, TaskState } from "./load-scheduler.ts";

/** @hime5 ecosystems.test.load-scheduler.unweighted */
const UNWEIGHTED = 0;

/** @hime5 ecosystems.test.load-scheduler.weights */
const WEIGHTS: Readonly<Record<string, number>> = { build: 30, check: 5, render: 90, test: 60 };

const boardOf = (states: Readonly<Record<string, TaskState>>): Board => ({
  dependsOn: new Map([
    ["test", ["build"]],
    ["render", ["build"]],
  ]),
  states: new Map(Object.entries(states)),
  weightOf: (task) => WEIGHTS[task] ?? UNWEIGHTED,
});

test("a task starts only after every task it depends on passed, heaviest first", () => {
  expect(
    ready(boardOf({ build: "running", check: "waiting", render: "waiting", test: "waiting" })),
  ).toStrictEqual(["check"]);
  expect(
    ready(boardOf({ build: "passed", check: "passed", render: "waiting", test: "waiting" })),
  ).toStrictEqual(["render", "test"]);
});

test("a task whose dependency failed or was skipped is blocked", () => {
  const board = boardOf({ build: "failed", check: "passed", render: "waiting", test: "waiting" });

  expect([blocked(board, "render"), blocked(board, "test"), blocked(board, "check")]).toStrictEqual(
    [true, true, false],
  );
});

test("another task starts only while a whole core is idle, and one always runs", () => {
  expect([
    admits({ running: 0, idleCores: 0 }),
    admits({ running: 2, idleCores: 0.4 }),
    admits({ running: 2, idleCores: 1.6 }),
  ]).toStrictEqual([true, false, true]);
});
