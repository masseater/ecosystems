import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { commandNameOf } from "#/presets/shell/command-name.ts";
import { commandWrites } from "#/presets/shell/writes.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import type { Analysis, Execute } from "./analysis.ts";
import { STATUS, functionKey, joinAll, scopeOf, setAll, setStatus, statusOf } from "./scope.ts";
import type { Change, Scope, Status } from "./scope.ts";

/** Shell function about to be run: its name and body. */
interface Callee {
  readonly name: string;
  readonly body: SyntaxNode;
}

/** Gives local variables of a finished function call back the states they had before it. */
const restore = (before: Scope, locals: ReadonlySet<string>, after: Scope): Scope => {
  const statuses = new Map(after.statuses);
  for (const local of locals) {
    const previous = Option.fromNullishOr(before.statuses.get(local));
    if (Option.isSome(previous)) {
      statuses.set(local, previous.value);
    } else {
      statuses.delete(local);
    }
  }
  return { statuses };
};

/** Runs a function body in the caller's state, then restores its locals. */
const callFunction = (
  analysis: Analysis,
  flow: Option.Option<Scope>,
  { name, body }: Callee,
): Option.Option<Scope> => {
  analysis.enter(name);
  const after = analysis.exec(flow, body);
  const locals = analysis.leave(name);
  return pipe(
    after,
    Option.map((scope) => restore(scopeOf(flow), locals, scope)),
  );
};

/**
 * Follows a call to a known shell function, joining with the state before it unless the function
 * was defined on every path.
 */
const call = (analysis: Analysis, flow: Option.Option<Scope>, name: string): Option.Option<Scope> =>
  pipe(
    analysis.bodyOf(name),
    Option.filter(() => !analysis.isCalling(name)),
    Option.match({
      onNone: () => flow,
      onSome: (body) => {
        const called = callFunction(analysis, flow, { name, body });
        if (Option.exists(flow, (scope) => statusOf(functionKey(name))(scope) === "clean")) {
          return called;
        }
        return joinAll([flow, called]);
      },
    }),
  );

/** Tells whether a command only assigns variables and runs nothing. */
const isAssignmentOnly = (node: SyntaxNode): boolean =>
  pipe(
    fieldOf("name")(node),
    Option.exists((name) =>
      pipe(
        name.children,
        Arr.some((child) => child.isMissing),
      ),
    ),
  );

/** Status a command write gives a variable, clean only for integer values. */
const writeStatus = (integer: boolean): Status => {
  if (integer) {
    return STATUS.clean;
  }
  return STATUS.dirty;
};

/**
 * Executes a simple command: assignments, writes to variables, exit and calls into shell functions.
 */
const command: Execute = (analysis, flow, node) => {
  if (isAssignmentOnly(node)) {
    return analysis.block(
      flow,
      pipe(
        node.namedChildren,
        Arr.filter((child) => child.type === "variable_assignment"),
      ),
    );
  }
  analysis.scan(flow, node);
  const name = Option.getOrElse(commandNameOf(node), () => "");
  if (name === "exit") {
    return Option.none();
  }
  const changes = pipe(
    commandWrites(node),
    Arr.map((write): Change => ({ name: write.name, status: writeStatus(write.integer) })),
  );
  return call(analysis, setAll(changes)(flow), name);
};

/** Records a shell function definition, analyzes its body once and marks the function defined. */
const defineFunction: Execute = (analysis, flow, node) => {
  const name = pipe(
    fieldOf("name")(node),
    Option.map((found) => found.text),
    Option.getOrElse(() => ""),
  );
  for (const body of Option.toArray(fieldOf("body")(node))) {
    analysis.define(name, body);
    callFunction(analysis, flow, { name, body });
  }
  return setStatus({ name: functionKey(name), status: STATUS.clean })(flow);
};

/**
 * Executor for each syntax node kind that runs commands or defines functions.
 * @hime5 fu4.shell-flow-calls.call-handlers
 */
export const CALL_HANDLERS: ReadonlyMap<string, Execute> = new Map<string, Execute>([
  ["command", command],
  ["function_definition", defineFunction],
]);
