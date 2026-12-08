import { Array as Arr, Match, Option, pipe } from "effect";
import type { AstNode } from "langium";

import type {
  Assign,
  Bar,
  Binding,
  CallStatement,
  Expression,
  Fn,
  For,
  If,
  Repeat,
  Statement,
  While,
} from "#generated/langium/ast.ts";

import type { From } from "./problem.ts";
import { countUp, declareIn, failIn, holderOf, isTopLevel, numberOf } from "./runtime.ts";
import type { Frames, Scope } from "./runtime.ts";
import { NOTHING } from "./values.ts";
import type { Value } from "./values.ts";

/**
 * Lowest repeat count a song may ask for, and where the repeat counter starts.
 * @hime5 fumx.statements.zero
 */
const ZERO = 0;

/**
 * What running a block of statements tells its caller: go on with the next statement, or leave the
 * function with a result.
 */
export type Signal = { readonly kind: "next" } | { readonly kind: "return"; readonly value: Value };

/**
 * Evaluator a song's statements run on, holding the scope and how to evaluate expressions, call
 * functions, expand bars and open nested scopes.
 */
export interface Machine {
  readonly scope: Scope;
  readonly value: From<Expression, Value>;
  readonly call: From<readonly [Fn, readonly Value[], AstNode], Value>;
  readonly expand: From<Bar, Bar>;
  readonly inner: From<Map<AstNode, Value>, Machine>;
  readonly at: From<Frames, Machine>;
  readonly run: From<readonly Statement[], Signal>;
}

/**
 * Outcome of a statement after which execution simply continues with the following one.
 * @hime5 fumx.statements.next
 */
export const NEXT: Signal = { kind: "next" };

/** Variables bound for one pass of a loop body, such as the current item of a for loop. */
type Frame = Map<AstNode, Value>;

/** Runs one pass of a loop body and stops the loop when the body returns or the song has halted. */
const passIn: From<Machine, From<readonly [readonly Statement[], Frame], Option.Option<Signal>>> =
  (machine) =>
  ([body, frame]) => {
    const signal = machine.inner(frame).run(body);
    if (signal.kind === "return" || machine.scope.state.halted) {
      return Option.some(signal);
    }
    return Option.none();
  };

/** Runs a loop body once per set of bindings until a pass returns or the song halts. */
const loopIn: From<Machine, From<readonly [readonly Statement[], readonly Frame[]], Signal>> =
  (machine) =>
  ([body, frames]) => {
    for (const frame of frames) {
      const stopped = passIn(machine)([body, frame]);
      if (Option.isSome(stopped)) {
        return stopped.value;
      }
    }
    return NEXT;
  };

/**
 * Evaluates a condition and treats it as true only when it gives a true boolean and the song has
 * not halted.
 */
const holdsIn: From<Machine, From<Expression, boolean>> = (machine) => (condition) => {
  const holds = machine.value(condition);
  return !machine.scope.state.halted && holds.kind === "bool" && holds.value;
};

/** Repeats a while loop body as long as its condition holds. */
const whileIn: From<Machine, From<While, Signal>> = (machine) => (loop) => {
  while (holdsIn(machine)(loop.condition)) {
    const stopped = passIn(machine)([loop.body, new Map()]);
    if (Option.isSome(stopped)) {
      return stopped.value;
    }
  }
  return NEXT;
};

/**
 * Runs the branch of an if statement whose condition holds, following else-if chains down to the
 * final else.
 */
const ifIn: From<Machine, From<If, Signal>> = (machine) => (node) => {
  if (holdsIn(machine)(node.condition)) {
    return machine.inner(new Map()).run(node.then);
  }
  return Option.match(Option.fromNullishOr(node.otherwise), {
    onNone: () => machine.inner(new Map()).run(node.else),
    onSome: (otherwise) => ifIn(machine)(otherwise),
  });
};

/**
 * Stores a new value in the variable a binding refers to, or reports that the name cannot be
 * assigned.
 */
const assignIn: From<Machine, From<readonly [Binding, Value], void>> =
  (machine) =>
  ([binding, value]) => {
    Option.match(holderOf(machine.scope)(binding), {
      onNone: () => {
        if (isTopLevel(binding)) {
          machine.scope.state.globals.set(binding, value);
          return;
        }
        failIn(machine.scope.state)({ node: binding, message: "この名前には代入できません" });
      },
      onSome: (holder) => {
        holder.set(binding, value);
      },
    });
  };

/** Reads how many times a repeat runs, reporting a count that is not a non-negative integer. */
const countedIn: From<Machine, From<Expression, Option.Option<number>>> = (machine) => (node) => {
  const count = numberOf(machine.value(node));
  if (Number.isInteger(count) && count >= ZERO) {
    return Option.some(count);
  }
  failIn(machine.scope.state)({ node, message: "repeat には 0 以上の整数を渡します" });
  return Option.none();
};

/**
 * Runs a for loop body once for each item of the list it iterates, reporting a value that is not a
 * list.
 */
const forIn: From<Machine, From<For, Signal>> = (machine) => (loop) => {
  const items = machine.value(loop.items);
  if (items.kind !== "list") {
    failIn(machine.scope.state)({ node: loop, message: "for にはリストを渡します" });
    return NEXT;
  }
  return loopIn(machine)([
    loop.body,
    pipe(
      items.items,
      Arr.map((item): Frame => new Map([[loop, item]])),
    ),
  ]);
};

/** Runs a repeat body the given number of times. */
const repeatIn: From<Machine, From<Repeat, Signal>> = (machine) => (repeat) =>
  Option.match(countedIn(machine)(repeat.count), {
    onNone: () => NEXT,
    onSome: (count) =>
      loopIn(machine)([repeat.body, Arr.map(countUp([ZERO, count]), (): Frame => new Map())]),
  });

/** Executes an assignment statement by evaluating its right side and storing it in the target. */
const assignmentIn: From<Machine, From<Assign, Signal>> = (machine) => (assign) => {
  Option.match(Option.fromNullishOr(assign.target.ref), {
    onNone: () => NOTHING,
    onSome: (target) => {
      assignIn(machine)([target, machine.value(assign.value)]);
    },
  });
  return NEXT;
};

/** Calls a function for its effects on the song, discarding what it returns. */
const callStatementIn: From<Machine, From<CallStatement, Signal>> = (machine) => (call) => {
  const args = pipe(
    call.args,
    Arr.map((arg) => machine.value(arg)),
  );
  Option.match(Option.fromNullishOr(call.callee.ref), {
    onNone: () => NOTHING,
    onSome: (fn) => machine.call([fn, args, call]),
  });
  return NEXT;
};

/**
 * Executes one song statement, appending bars, declaring and assigning variables, calling functions
 * and running control flow.
 */
export const runStatement: From<Machine, From<Statement, Signal>> = (machine) => (node) =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("$type")({
      Bar: (bar) => {
        machine.scope.state.bars.push(machine.expand(bar));
        return NEXT;
      },
      Fn: () => NEXT,
      Let: (binding) => {
        declareIn(machine.scope)([binding, machine.value(binding.value)]);
        return NEXT;
      },
      Assign: assignmentIn(machine),
      CallStatement: callStatementIn(machine),
      Return: (back): Signal => ({
        kind: "return",
        value: Option.match(Option.fromNullishOr(back.value), {
          onNone: () => NOTHING,
          onSome: (value) => machine.value(value),
        }),
      }),
      If: ifIn(machine),
      For: forIn(machine),
      Repeat: repeatIn(machine),
      While: whileIn(machine),
    }),
  );
