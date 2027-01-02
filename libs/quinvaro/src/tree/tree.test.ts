import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { array, constant, integer, letrec, oneof, record } from "fast-check";

import { pathAt } from "./tree.ts";

/** @hime5 quinvaro.test.tree.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.tree.start */
const START = 0;

/** @hime5 quinvaro.test.tree.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.tree.holder-index */
const HOLDER_INDEX = 0;

/** @hime5 quinvaro.test.tree.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.tree.leaf-width */
const LEAF_WIDTH = 1;

/** @hime5 quinvaro.test.tree.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.tree.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.tree.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.tree.node */
interface Node {
  readonly start: number;
  readonly end: number;
  readonly children: readonly Node[];
}

/** @hime5 quinvaro.test.tree.max-children */
const MAX_CHILDREN = 3;

/** @hime5 quinvaro.test.tree.width */
const WIDTH = 4;

const laidOut = (start: number, sizes: readonly Node[]): readonly Node[] => {
  const placed: Node[] = [];
  let cursor = start;
  for (const child of sizes) {
    const width = child.end - child.start;
    placed.push({ start: cursor, end: cursor + width, children: laidOut(cursor, child.children) });
    cursor += width;
  }
  return placed;
};

const sized = (children: readonly Node[]): Node => {
  let width = LEAF_WIDTH;
  for (const child of children) {
    width += child.end - child.start;
  }
  return { start: START, end: width, children };
};

const { tree: treeArb } = letrec<{ tree: Node }>((tie) => ({
  tree: oneof(
    { maxDepth: MAX_CHILDREN, depthIdentifier: "tree" },
    constant([]),
    array(tie("tree"), { maxLength: MAX_CHILDREN }),
  ).map((children) => sized(children)),
}));

/** @hime5 quinvaro.test.tree.plan-arb */
const planArb = record({ tree: treeArb, offset: integer({ min: -1, max: WIDTH * WIDTH }) });

const holderOf = (node: Node, offset: number): readonly Node[] => {
  for (const child of node.children) {
    if (child.start <= offset && offset < child.end) {
      return [child];
    }
  }
  return [];
};

const pathSpec = (root: Node, offset: number): readonly Node[] => {
  const path: Node[] = [root];
  let next = holderOf(root, offset);
  while (next.length > EMPTY_LENGTH) {
    path.push(...next);
    next = holderOf(next[HOLDER_INDEX] ?? root, offset);
  }
  return path;
};

const rooted = (root: Node): Node => ({ ...root, children: laidOut(root.start, root.children) });

oracleProperty({
  id: "quinvaro.path-at",
  owns: ["src/tree/tree.ts#pathAt"],
  law: {
    statement:
      "pathAt starts at the root and descends into the first child whose half-open span holds the offset until no child holds it.",
    authority: AUTHORITY,
    limits:
      "Evaluated on trees of depth up to the fast-check default with up to 3 children whose spans tile their parent from its start.",
  },
  histories: {
    arbitrary: planArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => pathSpec(rooted(plan.tree), plan.offset),
  driver: (plan, observe) => {
    const walk = pathAt<Node>({ children: (node) => node.children, span: (node) => node });
    observe(RESULT_CHECKPOINT, walk(rooted(plan.tree), plan.offset));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "pathAt descends", observedResult(observations), expected) ?? pass,
});
