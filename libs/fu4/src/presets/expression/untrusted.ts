import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Expr, ExprError, Token } from "#/presets/expression/ast.ts";
import { quote, sortedQuotes } from "#/presets/text/index.ts";

import { ROOTS, childOf, elementsOf, isLeaf } from "./input-tree.ts";
import type { InputNode } from "./input-tree.ts";

/**
 * Visitor that follows an expression tree and collects uses of inputs an attacker can control, such
 * as issue titles or branch names.
 */
export interface Untrusted {
  readonly enter: (expr: Expr) => void;
  readonly leave: (expr: Expr) => void;
  readonly finish: () => readonly ExprError[];
}

/**
 * Progress along a path into untrusted event data: whether an object filter is active, the input
 * tree nodes reached and the token where the path began.
 */
interface Walk {
  readonly filtering: boolean;
  readonly cur: readonly InputNode[];
  readonly start: Option.Option<Token>;
}

/** Walk state after visiting one node, with any finding the visit produced. */
interface Stepped {
  readonly walk: Walk;
  readonly error: Option.Option<ExprError>;
}

/**
 * Pointer to GitHub's guidance on preventing script injection, appended to every finding.
 * @hime5 fu4.expression-untrusted.advice
 */
const ADVICE =
  "see https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks for more details";

/**
 * Functions whose result is a boolean, so untrusted data passed to them cannot inject into a
 * script.
 * @hime5 fu4.expression-untrusted.safe-functions
 */
const SAFE = new Set(["contains", "startswith", "endswith"]);

/**
 * Amount the depth of nested safe calls changes on entering or leaving one.
 * @hime5 fu4.expression-untrusted.depth-step
 */
const STEP = 1;

/**
 * Safe-call depth meaning the walk is outside any safe function.
 * @hime5 fu4.expression-untrusted.no-safe-calls
 */
const NONE = 0;

/**
 * Number of reached inputs that selects the message for one direct property rather than an object
 * filter.
 * @hime5 fu4.expression-untrusted.single-input
 */
const SINGLE = 1;

/**
 * Walk state that is not following any path into event data.
 * @hime5 fu4.expression-untrusted.idle-walk
 */
const IDLE: Walk = { filtering: false, cur: [], start: Option.none() };

/** Tells whether a node calls a function that returns only a boolean. */
const isSafeCall = (expr: Expr): boolean =>
  expr.type === "call" && SAFE.has(Str.toLowerCase(expr.callee));

/** Finding text for one untrusted property, or for the properties an object filter extracts. */
const messageOf = (inputs: readonly string[]): string => {
  if (inputs.length === SINGLE) {
    return `${quote(Arr.join(inputs, ""))} is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable. ${ADVICE}`;
  }
  return `object filter extracts potentially untrusted properties ${sortedQuotes(inputs)}. avoid using the value directly in inline scripts. instead, pass the value through an environment variable. ${ADVICE}`;
};

/** Finding for the path just walked when it reached untrusted leaves of the input tree. */
const ended = (walk: Walk): Option.Option<ExprError> => {
  const inputs = pipe(
    walk.cur,
    Arr.filter(isLeaf),
    Arr.map((node) => node.path),
  );
  return pipe(
    walk.start,
    Option.filter(() => Arr.isReadonlyArrayNonEmpty(inputs)),
    Option.map((token) => ({ message: messageOf(inputs), line: token.line, column: token.column })),
  );
};

/** Closes the current path, giving its finding and returning to idle. */
const end = (walk: Walk): Stepped => ({ walk: IDLE, error: ended(walk) });

/** Continues the walk without a finding. */
const moved = (walk: Walk): Stepped => ({ walk, error: Option.none() });

/** Follows a property name into the input tree. */
const onProp = (walk: Walk, name: string): Stepped =>
  moved({
    ...walk,
    cur: pipe(
      walk.cur,
      Arr.flatMap((node) => Option.toArray(childOf(name)(node))),
    ),
  });

/**
 * Follows an index: a string key as a property, otherwise any element, or ends an active object
 * filter.
 */
const onIndex = (walk: Walk, index: Expr): Stepped => {
  if (index.type === "string") {
    return onProp(walk, index.value);
  }
  if (walk.filtering) {
    return moved({ ...walk, filtering: false });
  }
  return onProp(walk, "*");
};

/**
 * Closes any earlier path and starts a new one when the variable is a root of untrusted event data.
 */
const onVariable = (walk: Walk, name: string, token: Token): Stepped => {
  const { error } = end(walk);
  const started = Option.match(Rec.get(ROOTS, name), {
    onNone: () => IDLE,
    onSome: (root): Walk => ({ ...IDLE, start: Option.some(token), cur: [root] }),
  });
  return { walk: started, error };
};

/** Applies an object filter, moving to the elements of every node reached. */
const onFilter = (walk: Walk): Stepped =>
  moved({
    ...walk,
    filtering: true,
    cur: pipe(
      walk.cur,
      Arr.flatMap((node) => elementsOf(node)),
    ),
  });

/** Advances the walk by one expression node. */
const step = (walk: Walk, expr: Expr): Stepped => {
  if (expr.type === "variable") {
    return onVariable(walk, expr.name, expr.token);
  }
  if (expr.type === "object-deref") {
    return onProp(walk, expr.property);
  }
  if (expr.type === "index") {
    return onIndex(walk, expr.index);
  }
  if (expr.type === "array-deref") {
    return onFilter(walk);
  }
  return end(walk);
};

/**
 * Creates the visitor that reports untrusted inputs used directly in inline scripts, ignoring those
 * inside boolean-returning functions.
 */
export const untrusted = (): Untrusted => {
  const errors: ExprError[] = [];
  let walk = IDLE;
  let safeCalls = NONE;
  const record = (stepped: Stepped): void => {
    ({ walk } = stepped);
    errors.push(...Option.toArray(stepped.error));
  };
  return {
    enter: (expr): void => {
      if (isSafeCall(expr)) {
        safeCalls += STEP;
      }
    },
    leave: (expr): void => {
      if (safeCalls === NONE) {
        record(step(walk, expr));
      } else if (isSafeCall(expr)) {
        safeCalls -= STEP;
      }
    },
    finish: (): readonly ExprError[] => {
      record(end(walk));
      return errors;
    },
  };
};
