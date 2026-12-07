import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

import { scopeOf } from "./scope.ts";
import type { Scope } from "./scope.ts";
import { isCleanRead } from "./values.ts";

/**
 * Shared state of a data-flow pass over a shell script: running statements, recording reads and
 * tracking function definitions and calls.
 */
export interface Analysis {
  readonly exec: (flow: Option.Option<Scope>, node: SyntaxNode) => Option.Option<Scope>;
  readonly block: (
    flow: Option.Option<Scope>,
    statements: readonly SyntaxNode[],
  ) => Option.Option<Scope>;
  readonly scan: (flow: Option.Option<Scope>, node: SyntaxNode) => void;
  readonly define: (name: string, body: SyntaxNode) => void;
  readonly bodyOf: (name: string) => Option.Option<SyntaxNode>;
  readonly isCalling: (name: string) => boolean;
  readonly enter: (name: string) => void;
  readonly leave: (name: string) => ReadonlySet<string>;
  readonly addLocal: (name: string) => void;
  readonly inFunction: () => boolean;
  readonly cleanReads: () => ReadonlySet<number>;
}

/**
 * Runs one shell statement against the incoming variable states and returns the states after it, or
 * none when it exits.
 */
export type Execute = (
  analysis: Analysis,
  flow: Option.Option<Scope>,
  node: SyntaxNode,
) => Option.Option<Scope>;

/**
 * Syntax nodes that read a shell variable, whose cleanliness the pass records.
 * @hime5 fu4.shell-flow-analysis.expansion-nodes
 */
const EXPANSIONS = new Set(["simple_expansion", "expansion"]);

/**
 * Syntax nodes whose commands run in a nested shell and are analyzed as their own block.
 * @hime5 fu4.shell-flow-analysis.subshell-nodes
 */
const SUBSHELLS = new Set(["command_substitution", "process_substitution"]);

/**
 * Part of the pass that remembers function bodies, the call stack and each call's local variables.
 */
type Calls = Pick<
  Analysis,
  "define" | "bodyOf" | "isCalling" | "enter" | "leave" | "addLocal" | "inFunction"
>;

/** Creates the function bookkeeping of a pass. */
const callsOf = (): Calls => {
  const functions = new Map<string, SyntaxNode>();
  const calling = new Set<string>();
  const frames: Set<string>[] = [];
  return {
    define: (name, body): void => {
      functions.set(name, body);
    },
    bodyOf: (name) => Option.fromNullishOr(functions.get(name)),
    isCalling: (name) => calling.has(name),
    enter: (name): void => {
      calling.add(name);
      frames.push(new Set());
    },
    leave: (name): ReadonlySet<string> => {
      calling.delete(name);
      return frames.pop() ?? new Set();
    },
    addLocal: (name): void => {
      for (const frame of Option.toArray(Arr.last(frames))) {
        frame.add(name);
      }
    },
    inFunction: () => Arr.isArrayNonEmpty(frames),
  };
};

/** Record of every variable read and whether it was clean on every path reaching it. */
interface Reads {
  readonly record: (node: SyntaxNode, clean: boolean) => void;
  readonly cleanReads: () => ReadonlySet<number>;
}

/** Creates the read record of a pass, where one dirty path makes a read dirty. */
const readsOf = (): Reads => {
  const reads = new Map<number, boolean>();
  return {
    record: (node, clean): void => {
      reads.set(node.id, (reads.get(node.id) ?? true) && clean);
    },
    cleanReads: () =>
      new Set(
        pipe(
          Arr.fromIterable(reads),
          Arr.filter(([, clean]) => clean),
          Arr.map(([id]) => id),
        ),
      ),
  };
};

/** Walks a node's subtree recording variable reads and analyzing nested shells. */
const scanWith =
  (analysis: Analysis, reads: Reads, scope: Scope) =>
  (node: SyntaxNode): void => {
    if (SUBSHELLS.has(node.type)) {
      analysis.block(Option.some(scope), node.namedChildren);
      return;
    }
    if (EXPANSIONS.has(node.type)) {
      reads.record(node, isCleanRead(scope)(node));
    }
    for (const child of node.namedChildren) {
      scanWith(analysis, reads, scope)(child);
    }
  };

/** Creates a data-flow pass that runs statements with the given executor. */
export const makeAnalysis = (execute: Execute): Analysis => {
  const reads = readsOf();
  const analysis: Analysis = {
    ...callsOf(),
    exec: (flow, node) => execute(analysis, flow, node),
    block: (flow, statements) => {
      let current = flow;
      for (const statement of statements) {
        current = execute(analysis, current, statement);
      }
      return current;
    },
    scan: (flow, node) => {
      scanWith(analysis, reads, scopeOf(flow))(node);
    },
    cleanReads: reads.cleanReads,
  };
  return analysis;
};
