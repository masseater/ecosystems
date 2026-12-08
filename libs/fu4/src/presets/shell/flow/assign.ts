import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { isAppending, targetOf } from "#/presets/shell/assignment.ts";
import type { Target } from "#/presets/shell/assignment.ts";
import { assignmentNameOf } from "#/presets/shell/node.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import type { Analysis, Execute } from "./analysis.ts";
import { STATUS, appendAll, integerKey, isInteger, setAll, setStatus, statusOf } from "./scope.ts";
import type { Scope, Status } from "./scope.ts";
import { valueStatus } from "./values.ts";

/** @hime5 fu4.shell-assign.local-keywords Declaration commands that make a variable local when used inside a function. */
const LOCAL_KEYWORDS = new Set(["local", "declare", "typeset"]);

/** @hime5 fu4.shell-assign.flag-prefix-length Length of the dash or plus sign in front of declaration options, dropped to read the option letters. */
const FLAG = 1;

interface Assignment {
  readonly node: SyntaxNode;
  readonly integer: boolean;
}

const assignedStatus = (scope: Scope, { node, integer }: Assignment, name: string): Status => {
  if (integer || isInteger(name)(scope)) {
    return STATUS.clean;
  }
  return Option.match(fieldOf("value")(node), {
    onNone: (): Status => STATUS.empty,
    onSome: valueStatus(scope),
  });
};

const nextStatus = (scope: Scope, assignment: Assignment, target: Target): Status => {
  if (target.subscript) {
    return STATUS.dirty;
  }
  const status = assignedStatus(scope, assignment, target.name);
  if (isAppending(assignment.node)) {
    return appendAll([statusOf(target.name)(scope), status]);
  }
  return status;
};

const assign = (
  analysis: Analysis,
  flow: Option.Option<Scope>,
  assignment: Assignment,
): Option.Option<Scope> => {
  for (const found of Option.toArray(fieldOf("value")(assignment.node))) {
    analysis.scan(flow, found);
  }
  return pipe(
    Option.all({ scope: flow, target: targetOf(assignment.node) }),
    Option.match({
      onNone: () => flow,
      onSome: ({ scope, target }) =>
        setStatus({ name: target.name, status: nextStatus(scope, assignment, target) })(flow),
    }),
  );
};

const flagsOf =
  (prefix: string) =>
  (node: SyntaxNode): string =>
    pipe(
      node.namedChildren,
      Arr.filter((child) => child.type === "word" && Str.startsWith(prefix)(child.text)),
      Arr.map((child) => Str.slice(FLAG)(child.text)),
      Arr.join(""),
    );

const declaredName = (child: SyntaxNode): Option.Option<string> => {
  if (child.type === "variable_name") {
    return Option.some(child.text);
  }
  return assignmentNameOf(child);
};

interface Declaration {
  readonly integer: boolean;
  readonly local: boolean;
}

const declarationOf = (node: SyntaxNode): Declaration => {
  const flags = flagsOf("-")(node);
  const keyword = pipe(
    Arr.head(node.children),
    Option.map((child) => child.text),
    Option.getOrElse(() => ""),
  );
  return {
    integer: Str.includes("i")(flags),
    local: LOCAL_KEYWORDS.has(keyword) && !Str.includes("g")(flags),
  };
};

const integerStatus = (node: SyntaxNode, integer: boolean): Option.Option<Status> => {
  if (integer) {
    return Option.some("clean");
  }
  if (Str.includes("i")(flagsOf("+")(node))) {
    return Option.some("dirty");
  }
  return Option.none();
};

const declaredStatus = (
  analysis: Analysis,
  { integer, local }: Declaration,
): Option.Option<Status> => {
  if (integer) {
    return Option.some("clean");
  }
  if (local && analysis.inFunction()) {
    return Option.some("empty");
  }
  return Option.none();
};

type Step = (flow: Option.Option<Scope>) => Option.Option<Scope>;

const declareChild = (analysis: Analysis, declaration: Declaration, child: SyntaxNode): Step => {
  if (declaration.local) {
    for (const found of Option.toArray(declaredName(child))) {
      analysis.addLocal(found);
      analysis.addLocal(integerKey(found));
    }
  }
  if (child.type === "variable_assignment") {
    return (flow) => assign(analysis, flow, { node: child, integer: declaration.integer });
  }
  if (child.type === "variable_name") {
    return (flow) =>
      pipe(
        declaredStatus(analysis, declaration),
        Option.match({
          onNone: () => flow,
          onSome: (status) => setStatus({ name: child.text, status })(flow),
        }),
      );
  }
  return (flow) => {
    analysis.scan(flow, child);
    return flow;
  };
};

const integerMarks =
  (node: SyntaxNode, declaration: Declaration): Step =>
  (flow) =>
    pipe(
      integerStatus(node, declaration.integer),
      Option.match({
        onNone: () => flow,
        onSome: (status) =>
          setAll(
            pipe(
              node.namedChildren,
              Arr.flatMap((child) => Option.toArray(declaredName(child))),
              Arr.map((name) => ({ name: integerKey(name), status })),
            ),
          )(flow),
      }),
    );

const declare: Execute = (analysis, flow, node) => {
  const declaration = declarationOf(node);
  return Arr.reduce(node.namedChildren, integerMarks(node, declaration)(flow), (current, child) =>
    declareChild(analysis, declaration, child)(current),
  );
};

/** @hime5 fu4.shell-assign.handlers Flow handlers for assignments and declaration commands by node type, used by the variable safety analysis. */
export const ASSIGN_HANDLERS: ReadonlyMap<string, Execute> = new Map<string, Execute>([
  [
    "variable_assignment",
    (analysis, flow, node): Option.Option<Scope> =>
      assign(analysis, flow, { node, integer: false }),
  ],
  ["declaration_command", declare],
]);
