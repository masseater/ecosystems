import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

import { makeAnalysis } from "./analysis.ts";
import type { Execute } from "./analysis.ts";
import { ASSIGN_HANDLERS } from "./assign.ts";
import { CALL_HANDLERS } from "./calls.ts";
import { initialScope, setAll } from "./scope.ts";
import type { Scope } from "./scope.ts";
import { STATEMENT_HANDLERS } from "./statements.ts";

/** Runs the statements of a block in order, threading the variable scope through them. */
const sequence: Execute = (analysis, flow, node) => analysis.block(flow, node.namedChildren);

/** Scans an unset command and marks the variables it removes as no longer safe to read unquoted. */
const unset: Execute = (analysis, flow, node) => {
  analysis.scan(flow, node);
  return setAll(
    pipe(
      node.namedChildren,
      Arr.filter((child) => child.type === "variable_name"),
      Arr.map((child) => ({ name: child.text, status: "dirty" as const })),
    ),
  )(flow);
};

/**
 * Runs each element of a pipeline on its own, since pipeline stages run in subshells and their
 * assignments do not leak.
 */
const isolated: Execute = (analysis, flow, node) => {
  for (const child of node.namedChildren) {
    analysis.exec(flow, child);
  }
  return flow;
};

/** Runs a subshell body but discards its scope changes, as a subshell cannot affect the parent. */
const subshell: Execute = (analysis, flow, node) => {
  sequence(analysis, flow, node);
  return flow;
};

/** Fallback that records the variable reads of a node without changing the scope. */
const scanOnly: Execute = (analysis, flow, node) => {
  analysis.scan(flow, node);
  return flow;
};

/**
 * Dispatch table from syntax node type to the data flow step that interprets it.
 * @hime5 fu4.shell-flow.handlers
 */
const HANDLERS: ReadonlyMap<string, Execute> = new Map<string, Execute>([
  ["comment", (_analysis, flow): Option.Option<Scope> => flow],
  ["program", sequence],
  ["compound_statement", sequence],
  ["do_group", sequence],
  ["variable_assignments", sequence],
  ["negated_command", sequence],
  ["unset_command", unset],
  ["pipeline", isolated],
  ["subshell", subshell],
  ...ASSIGN_HANDLERS,
  ...CALL_HANDLERS,
  ...STATEMENT_HANDLERS,
]);

/**
 * Interprets one syntax node with its registered data flow step, or only scans it when none is
 * registered.
 */
const execute: Execute = (analysis, flow, node) =>
  pipe(
    Option.fromNullishOr(HANDLERS.get(node.type)),
    Option.getOrElse(() => scanOnly),
  )(analysis, flow, node);

/**
 * Runs the data flow analysis over a script and returns the ids of variable reads known to hold
 * values that need no quoting.
 */
export const cleanReads = (root: SyntaxNode): ReadonlySet<number> => {
  const analysis = makeAnalysis(execute);
  analysis.exec(Option.some(initialScope()), root);
  return analysis.cleanReads();
};
