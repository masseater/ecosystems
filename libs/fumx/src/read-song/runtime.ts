import { Array as Arr, Match, Option, pipe } from "effect";
import type { Predicate } from "effect";
import type { AstNode } from "langium";

import { isLet, isSong } from "#generated/langium/ast.ts";
import type { Bar, Binding, Builtin, Let } from "#generated/langium/ast.ts";

import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";
import { NOTHING, numberValue } from "./values.ts";
import type { Value } from "./values.ts";

/**
 * Evaluation budget that stops scripts with endless loops or recursion.
 * @hime5 fumx.runtime.step-limit
 */
export const STEP_LIMIT = 1_000_000;

/**
 * Deepest function nesting allowed before a call is refused.
 * @hime5 fumx.runtime.depth-limit
 */
export const DEPTH_LIMIT = 256;

/**
 * Fixed starting point of the random sequence so every reading of a song gives the same result.
 * @hime5 fumx.runtime.seed
 */
const SEED = 20_260_916;

/**
 * Multiplier of the Park-Miller generator behind random.
 * @hime5 fumx.runtime.multiplier
 */
const MULTIPLIER = 48_271;

/**
 * Prime modulus of the Park-Miller generator, 2^31 - 1.
 * @hime5 fumx.runtime.modulus
 */
const MODULUS = 2_147_483_647;

/**
 * Starting count and index of the first argument.
 * @hime5 fumx.runtime.zero
 */
const ZERO = 0;

/**
 * Step increment and index of the second argument.
 * @hime5 fumx.runtime.one
 */
const ONE = 1;

/**
 * Mutable bookkeeping of one script run: steps taken, call depth, halt flag, random seed, problems,
 * emitted bars and globals.
 */
export interface State {
  steps: number;
  depth: number;
  halted: boolean;
  seed: number;
  readonly problems: Problem[];
  readonly bars: Bar[];
  readonly globals: Map<AstNode, Value>;
}

/** Stack of local variable maps, innermost last. */
export type Frames = readonly Map<AstNode, Value>[];

/** Run state together with the local frames visible at one point. */
export interface Scope {
  readonly state: State;
  readonly frames: Frames;
}

/** Node where evaluation went wrong and the message to report. */
export interface Fault {
  readonly node: AstNode;
  readonly message: string;
}

/** Initial bookkeeping for a new script run. */
export const freshState = (): State => ({
  steps: ZERO,
  depth: ZERO,
  halted: false,
  seed: SEED,
  problems: [],
  bars: [],
  globals: new Map(),
});

/**
 * Records the first runtime error and halts the run, since later errors would only follow from it.
 */
export const failIn: From<State, From<Fault, Value>> =
  (state) =>
  ({ node, message }) => {
    if (!state.halted) {
      state.problems.push(problemAt(node)("$type")(message));
    }
    state.halted = true;
    return NOTHING;
  };

/**
 * Charges one step to the budget, halting when it is exceeded, and tells whether evaluation may
 * continue.
 */
export const tickIn: From<State, From<AstNode, boolean>> = (state) => (node) => {
  state.steps += ONE;
  if (state.steps > STEP_LIMIT) {
    failIn(state)({
      node,
      message: `評価が手数の上限（${String(STEP_LIMIT)}）を超えました。止まらない繰り返しか再帰がないか確かめてください`,
    });
  }
  return !state.halted;
};

/** Advances the deterministic generator and returns a number between zero and one. */
const nextRandom: From<State, number> = (state) => {
  state.seed = (state.seed * MULTIPLIER) % MODULUS;
  return (state.seed - ONE) / (MODULUS - ONE);
};

/** Recognizes a let declared directly in the song, which is evaluated lazily on first use. */
export const isTopLevel: Predicate.Refinement<AstNode, Let> = (node): node is Let =>
  isLet(node) && isSong(node.$container);

/** Innermost local frame that defines a binding. */
const frameHolding: From<Frames, From<Binding, Option.Option<Map<AstNode, Value>>>> =
  (frames) => (binding) =>
    pipe(
      Arr.reverse(frames),
      Arr.findFirst((frame) => frame.has(binding)),
    );

/** Map that holds a binding, searching local frames first and then globals. */
export const holderOf: From<Scope, From<Binding, Option.Option<Map<AstNode, Value>>>> =
  (scope) => (binding) =>
    pipe(
      frameHolding(scope.frames)(binding),
      Option.orElse(() =>
        Option.liftPredicate(scope.state.globals, (globals) => globals.has(binding)),
      ),
    );

/** Value currently bound to a binding in scope, if any. */
export const heldValue: From<Scope, From<Binding, Option.Option<Value>>> = (scope) => (binding) =>
  pipe(
    holderOf(scope)(binding),
    Option.flatMap((holder) => Option.fromNullishOr(holder.get(binding))),
  );

/** Binds a new variable in the innermost frame, or among globals at top level. */
export const declareIn: From<Scope, From<readonly [Binding, Value], void>> =
  (scope) =>
  ([binding, value]) => {
    Option.getOrElse(Arr.last(scope.frames), () => scope.state.globals).set(binding, value);
  };

/** Whole numbers from the start up to but not including the end. */
export const countUp: From<readonly [number, number], readonly number[]> = ([from, to]) => {
  const items: number[] = [];
  for (let current = from; current < to; current += ONE) {
    items.push(current);
  }
  return items;
};

/** Plain number inside a value, or NaN for any other kind. */
export const numberOf: From<Value, number> = (value) => {
  if (value.kind === "number") {
    return value.value;
  }
  return Number.NaN;
};

/** Argument at a position, or nothing when absent. */
const at: From<readonly Value[], From<number, Value>> = (args) => (index) =>
  pipe(
    Arr.get(args, index),
    Option.getOrElse(() => NOTHING),
  );

/** Start and end of range, where a single argument means counting from zero. */
const boundsOf: From<readonly Value[], readonly [number, number]> = (args) => {
  const first = numberOf(at(args)(ZERO));
  if (args.length === ONE) {
    return [ZERO, first];
  }
  return [first, numberOf(at(args)(ONE))];
};

/** Implements range, listing consecutive integers and failing for non-integer bounds. */
const rangeOf: From<State, From<readonly [Builtin, readonly Value[]], Value>> =
  (state) =>
  ([node, args]) => {
    const bounds = boundsOf(args);
    const whole = pipe(
      bounds,
      Arr.every((bound) => Number.isInteger(bound)),
    );
    if (!whole) {
      return failIn(state)({ node, message: "range には整数を渡します" });
    }
    return {
      kind: "list",
      items: pipe(
        countUp(bounds),
        Arr.map((item) => numberValue(item)),
      ),
    };
  };

/** Implements len, counting list items or string characters. */
const lengthOf: From<Value, Value> = (value) => {
  if (value.kind === "list") {
    return numberValue(value.items.length);
  }
  if (value.kind === "string") {
    return numberValue(value.value.length);
  }
  return numberValue(ZERO);
};

/** Implements push, returning a list with one more element at the end. */
const pushed: From<readonly Value[], Value> = (args) => {
  const list = at(args)(ZERO);
  if (list.kind !== "list") {
    return list;
  }
  return { kind: "list", items: Arr.append(list.items, at(args)(ONE)) };
};

/** Evaluates the built-in functions range, len, push, floor and random. */
export const builtinIn: From<State, From<readonly [Builtin, readonly Value[]], Value>> =
  (state) =>
  ([node, args]) =>
    Match.value(node.name).pipe(
      Match.when("range", () => rangeOf(state)([node, args])),
      Match.when("len", () => lengthOf(at(args)(ZERO))),
      Match.when("push", () => pushed(args)),
      Match.when("floor", () => {
        const amount = numberOf(at(args)(ZERO));
        return numberValue(Math.floor(amount));
      }),
      Match.orElse(() => {
        const low = numberOf(at(args)(ZERO));
        const high = numberOf(at(args)(ONE));
        return numberValue(low + nextRandom(state) * (high - low));
      }),
    );
