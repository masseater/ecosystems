import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import type { Analysis, Execute } from "./analysis.ts";
import { STATUS, joinAll, mergeAll, scopeOf, setStatus } from "./scope.ts";
import type { Scope, Status } from "./scope.ts";
import { valueStatus } from "./values.ts";

/**
 * Node types of the elif and else parts of an if statement, which are handled as separate branches
 * rather than as statements of the main branch.
 * @hime5 fu4.statements.branch-clauses
 */
const CLAUSES = new Set(["elif_clause", "else_clause"]);

/**
 * Statements of an if or elif part divided at the then keyword into the test and the body it
 * guards.
 */
interface Split {
  readonly condition: readonly SyntaxNode[];
  readonly body: readonly SyntaxNode[];
}

/**
 * Tells whether a child node is a statement to run, leaving out keywords and the elif and else
 * parts.
 */
const isStatement = (child: SyntaxNode): boolean => child.named && !CLAUSES.has(child.type);

/**
 * Divides an if or elif node into its test statements and its body statements at the then keyword.
 */
const splitAtThen = (node: SyntaxNode): Split => {
  const index = pipe(
    node.children,
    Arr.findFirstIndex((child) => !child.named && child.type === "then"),
    Option.getOrElse(() => node.children.length),
  );
  return {
    condition: pipe(node.children, Arr.take(index), Arr.filter(isStatement)),
    body: pipe(node.children, Arr.drop(index), Arr.filter(isStatement)),
  };
};

/**
 * What the elif and else parts of an if statement need: the analysis, the if node and the scope
 * after its first test.
 */
interface Clauses {
  readonly analysis: Analysis;
  readonly node: SyntaxNode;
  readonly tested: Option.Option<Scope>;
}

/**
 * Runs each elif test and body and the else body in turn, giving the scope each alternative leaves
 * behind.
 */
const clauseOutcomes = ({ analysis, node, tested }: Clauses): readonly Option.Option<Scope>[] => {
  let current = tested;
  const outcomes: Option.Option<Scope>[] = [];
  for (const clause of node.namedChildren) {
    if (clause.type === "elif_clause") {
      const split = splitAtThen(clause);
      current = analysis.block(current, split.condition);
      outcomes.push(analysis.block(current, split.body));
    }
  }
  const otherwise = pipe(
    node.namedChildren,
    Arr.findFirst((clause) => clause.type === "else_clause"),
    Option.match({
      onNone: () => current,
      onSome: (clause) => analysis.block(current, clause.namedChildren),
    }),
  );
  return [...outcomes, otherwise];
};

/**
 * Follows an if statement through every alternative and joins the scopes they leave, so a variable
 * is clean afterwards only if every path keeps it clean.
 */
const branch: Execute = (analysis, flow, node) => {
  const { condition, body } = splitAtThen(node);
  const tested = analysis.block(flow, condition);
  return joinAll([analysis.block(tested, body), ...clauseOutcomes({ analysis, node, tested })]);
};

/** Statements inside the body field of a loop, or none when it has no body. */
const bodyOf = (node: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    fieldOf("body")(node),
    Option.map((body) => body.namedChildren),
    Option.getOrElse((): readonly SyntaxNode[] => []),
  );

/**
 * Follows a while or until loop through its test and body twice, so values set in one pass are seen
 * by the next.
 */
const loop: Execute = (analysis, flow, node) => {
  const conditions = fieldsOf("condition")(node);
  const body = bodyOf(node);
  const first = analysis.block(flow, conditions);
  const looped = analysis.block(first, body);
  const second = analysis.block(joinAll([first, looped]), conditions);
  analysis.block(second, body);
  return joinAll([first, second]);
};

/**
 * Whether the words a for loop iterates over are all safe to expand unquoted, counting an implicit
 * list of positional parameters as unsafe.
 */
const valuesStatus = (flow: Option.Option<Scope>, values: readonly SyntaxNode[]): Status => {
  if (!Arr.isReadonlyArrayNonEmpty(values)) {
    return STATUS.dirty;
  }
  const statusIn = valueStatus(scopeOf(flow));
  return mergeAll(pipe(values, Arr.map(statusIn)));
};

/**
 * Follows a for-in loop, giving its loop variable the combined safety of the listed words and
 * running the body twice.
 */
const forIn: Execute = (analysis, flow, node) => {
  const values = fieldsOf("value")(node);
  for (const value of values) {
    analysis.scan(flow, value);
  }
  const change = {
    name: pipe(
      fieldOf("variable")(node),
      Option.map((found) => found.text),
      Option.getOrElse(() => ""),
    ),
    status: valuesStatus(flow, values),
  };
  const body = bodyOf(node);
  const entry = setStatus(change)(flow);
  const looped = analysis.block(entry, body);
  const again = analysis.block(joinAll([entry, setStatus(change)(looped)]), body);
  return joinAll([flow, looped, again]);
};

/** Follows an arithmetic for loop, scanning its header expressions and running the body twice. */
const cStyleFor: Execute = (analysis, flow, node) => {
  for (const child of node.namedChildren) {
    if (child.field !== "body") {
      analysis.scan(flow, child);
    }
  }
  const body = bodyOf(node);
  const looped = analysis.block(flow, body);
  const again = analysis.block(joinAll([flow, looped]), body);
  return joinAll([flow, looped, again]);
};

/**
 * Follows a case statement, joining the scope after no pattern matches with the scope each
 * pattern's statements leave.
 */
const caseOf: Execute = (analysis, flow, node) => {
  for (const value of fieldsOf("value")(node)) {
    analysis.scan(flow, value);
  }
  const outcomes = [flow];
  for (const item of node.namedChildren) {
    if (item.type === "case_item") {
      for (const value of fieldsOf("value")(item)) {
        analysis.scan(flow, value);
      }
      const statements = pipe(
        item.namedChildren,
        Arr.filter((child) => child.field !== "value"),
      );
      outcomes.push(analysis.block(flow, statements));
    }
  }
  return joinAll(outcomes);
};

/** Scans the redirections of a statement and then follows the statement they apply to. */
const redirected: Execute = (analysis, flow, node) => {
  for (const redirect of fieldsOf("redirect")(node)) {
    analysis.scan(flow, redirect);
  }
  return Option.match(fieldOf("body")(node), {
    onNone: () => flow,
    onSome: (body) => analysis.exec(flow, body),
  });
};

/** Follows a command list joined by and or or, where the second command may or may not run. */
const list: Execute = (analysis, flow, node) => {
  const [left, right] = node.namedChildren;
  const first = Option.match(Option.fromNullishOr(left), {
    onNone: () => flow,
    onSome: (found) => analysis.exec(flow, found),
  });
  const second = Option.match(Option.fromNullishOr(right), {
    onNone: () => first,
    onSome: (found) => analysis.exec(first, found),
  });
  return joinAll([first, second]);
};

/**
 * Flow handlers for compound shell statements by node type, used by the variable safety analysis.
 * @hime5 fu4.statements.handlers
 */
export const STATEMENT_HANDLERS: ReadonlyMap<string, Execute> = new Map<string, Execute>([
  ["if_statement", branch],
  ["while_statement", loop],
  ["for_statement", forIn],
  ["c_style_for_statement", cStyleFor],
  ["case_statement", caseOf],
  ["redirected_statement", redirected],
  ["list", list],
]);
