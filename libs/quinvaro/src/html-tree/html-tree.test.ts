import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, pipe } from "effect";
import { array, constantFrom, letrec, oneof, record, string } from "fast-check";

import { attributeOf, isElement, textOf } from "./html-tree.ts";

/** @hime5 quinvaro.test.html-tree.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.html-tree.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.html-tree.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.html-tree.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.html-tree.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.html-tree.node */
type Node =
  | { readonly value: string }
  | { readonly nodeName: string; readonly data: string }
  | {
      readonly tagName: string;
      readonly attrs: readonly { readonly name: string; readonly value: string }[];
      readonly childNodes: readonly Node[];
    };

/** @hime5 quinvaro.test.html-tree.names */
const NAMES: readonly string[] = ["href", "class", "id"];

/** @hime5 quinvaro.test.html-tree.max-children */
const MAX_CHILDREN = 3;

/** @hime5 quinvaro.test.html-tree.attribute-arb */
const attributeArb = record({ name: constantFrom(...NAMES), value: string({ maxLength: 3 }) });

/** @hime5 quinvaro.test.html-tree.leaf-arb */
const leafArb = oneof(
  record({ value: string({ maxLength: 3 }) }),
  record({ nodeName: constantFrom("#comment"), data: string({ maxLength: 3 }) }),
);

const { element: elementArb } = letrec<{ element: Node; node: Node }>((tie) => ({
  element: record({
    tagName: constantFrom("p", "a"),
    attrs: array(attributeArb, { maxLength: MAX_CHILDREN }),
    childNodes: array(tie("node"), { maxLength: MAX_CHILDREN, depthIdentifier: "html" }),
  }),
  node: oneof({ depthIdentifier: "html" }, leafArb, tie("element")),
}));

/** @hime5 quinvaro.test.html-tree.reading */
interface Reading {
  readonly element: boolean;
  readonly text: string;
  readonly attributes: readonly (readonly string[])[];
}

const textSpec = (node: Node): string => {
  if ("value" in node) {
    return node.value;
  }
  if ("childNodes" in node) {
    let text = "";
    for (const child of node.childNodes) {
      text += textSpec(child);
    }
    return text;
  }
  return "";
};

const attributeSpec = (node: Node, name: string): readonly string[] => {
  if ("attrs" in node) {
    for (const attribute of node.attrs) {
      if (attribute.name === name) {
        return [attribute.value];
      }
    }
  }
  return [];
};

const readingSpec = (node: Node): Reading => ({
  element: "tagName" in node,
  text: textSpec(node),
  attributes: pipe(
    NAMES,
    Arr.map((name) => attributeSpec(node, name)),
  ),
});

const readingOf = (node: Node): Reading => {
  if (isElement(node)) {
    return {
      element: true,
      text: textOf(node),
      attributes: pipe(
        NAMES,
        Arr.map((name) => Option.toArray(attributeOf(name)(node))),
      ),
    };
  }
  return {
    element: false,
    text: textSpec(node),
    attributes: pipe(
      NAMES,
      Arr.map(() => []),
    ),
  };
};

oracleProperty({
  id: "quinvaro.html-tree",
  owns: [
    "src/html-tree/html-tree.ts#isElement",
    "src/html-tree/html-tree.ts#textOf",
    "src/html-tree/html-tree.ts#attributeOf",
  ],
  law: {
    statement:
      "isElement is true for nodes with a tag name, attributes and children, textOf concatenates the values of every text node below in document order and skips comments, and attributeOf gives the value of the first attribute with that name.",
    authority: AUTHORITY,
    limits: "Evaluated on parse5-shaped trees of p and a elements, text nodes and comments.",
  },
  histories: {
    arbitrary: oneof(elementArb, leafArb),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => readingSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, readingOf(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "html-tree reads nodes", observedResult(observations), expected) ??
    pass,
});
