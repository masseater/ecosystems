import { Array as Arr, Option, Result, String as Str } from "effect";

import type { Position } from "#/config/index.ts";
import { checkerOf, parse } from "#/presets/expression/index.ts";
import type { Checker, ExprType, Expr, ExprError } from "#/presets/expression/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv, Typed, Vars } from "./env.ts";

/**
 * Opening delimiter that starts an embedded expression in a workflow string.
 * @hime5 fu4.scan.expression-open
 */
const OPEN = "${{";

/**
 * Offset between one-based positions, used to place an error found inside an expression at its
 * position in the file.
 * @hime5 fu4.scan.position-base
 */
const BASE = 1;

/**
 * Zero offset, both where scanning starts and the parsed length that marks an empty expression.
 * @hime5 fu4.scan.zero-offset
 */
const NONE = 0;

/**
 * Where in a workflow an expression appears: whether untrusted input there is dangerous and the
 * workflow key that limits which contexts are available.
 */
export interface Site {
  readonly untrusted: boolean;
  readonly key: string;
}

/**
 * Reports an expression error at its position in the workflow file, shifting it by where the
 * expression starts.
 */
export const report =
  (env: ExprEnv) =>
  (at: Position) =>
  (error: ExprError): void => {
    env.fail(
      { line: error.line + at.line - BASE, column: error.column + at.column - BASE },
      error.message,
    );
  };

/**
 * Gives the expression checker the types of the matrix, steps, needs, jobs, secrets and inputs
 * contexts known at this point of the workflow.
 */
const prepare = (checker: Checker, vars: Vars): void => {
  for (const [name, type] of [
    ["matrix", vars.matrix],
    ["steps", vars.steps],
    ["needs", vars.needs],
    ["jobs", vars.jobs],
  ] as const) {
    for (const found of Option.toArray(type)) {
      checker.setVar(name, found);
    }
  }
  for (const found of Option.toArray(vars.secrets)) {
    checker.updateSecrets(found);
  }
  for (const found of Option.toArray(vars.inputs)) {
    checker.updateInputs(found);
  }
  for (const found of Option.toArray(vars.dispatchInputs)) {
    checker.updateDispatchInputs(found);
  }
};

/**
 * Type checks a parsed expression at its site, reports its errors and yields its type only when it
 * has none.
 */
export const checkNode =
  (env: ExprEnv) =>
  (site: Site) =>
  (expr: Expr, at: Position): Option.Option<ExprType> => {
    const checker = checkerOf({ untrusted: site.untrusted, configVars: env.configVars });
    prepare(checker, env.vars());
    if (Str.isNonEmpty(site.key)) {
      checker.setWorkflowKey(site.key);
    }
    const checked = checker.check(expr);
    for (const error of checked.errors) {
      report(env)(at)(error);
    }
    return Option.liftPredicate(checked.type, () => Arr.isReadonlyArrayEmpty(checked.errors));
  };

/**
 * Outcome of checking expression source: its type when valid and how many characters the parser
 * consumed.
 */
export interface Semantics {
  readonly type: Option.Option<ExprType>;
  readonly offset: number;
}

/**
 * Parses and type checks the source following an opening delimiter, reporting a parse error or the
 * checker's errors.
 */
export const checkSource =
  (env: ExprEnv) =>
  (site: Site) =>
  (source: string, at: Position): Semantics => {
    const parsed = parse(source);
    if (Result.isFailure(parsed.result)) {
      report(env)(at)(parsed.result.failure);
      return { type: Option.none(), offset: parsed.offset };
    }
    return { type: checkNode(env)(site)(parsed.result.success, at), offset: parsed.offset };
  };

/**
 * Column of the first character of a YAML string's value, skipping the opening quote of a quoted
 * scalar.
 */
const startColumn = (text: Text): number => text.column + Number(text.quoted);

/**
 * Position of the expression scan: the text still to scan and its offset from the start of the
 * string.
 */
interface Cursor {
  readonly rest: string;
  readonly offset: number;
}

/**
 * Result of looking for the next embedded expression: none left, an invalid one, an empty one, or a
 * typed one with where to continue.
 */
type Scanned =
  | { readonly kind: "end" }
  | { readonly kind: "invalid" }
  | { readonly kind: "empty" }
  | { readonly kind: "typed"; readonly typed: Typed; readonly cursor: Cursor };

/**
 * The context a scan of one workflow string runs in: the expression environment, the site and the
 * string itself.
 */
interface Scan {
  readonly env: ExprEnv;
  readonly site: Site;
  readonly text: Text;
}

/**
 * Cursor at the very beginning of a string, before any expression has been scanned.
 * @hime5 fu4.scan.start-cursor
 */
const START: Cursor = { rest: "", offset: NONE };

/**
 * Checks the expression that starts at a given offset and classifies the outcome, moving the cursor
 * past it when it is typed.
 */
const scanAt = ({ env, site, text }: Scan, cursor: Cursor, start: number): Scanned => {
  const rest = Str.slice(start)(cursor.rest);
  const offset = cursor.offset + start;
  const column = startColumn(text) + offset;
  const checked = checkSource(env)(site)(rest, { line: text.line, column });
  if (Option.isNone(checked.type)) {
    return { kind: "invalid" };
  }
  if (checked.offset === NONE) {
    return { kind: "empty" };
  }
  return {
    kind: "typed",
    typed: { type: checked.type.value, line: text.line, column: column - OPEN.length },
    cursor: { rest: Str.slice(checked.offset)(rest), offset: offset + checked.offset },
  };
};

/**
 * Finds the next opening delimiter in the remaining text and checks the expression after it, or
 * signals that the string has no more.
 */
const scanNext =
  (scan: Scan) =>
  (cursor: Cursor): Scanned =>
    Option.match(Str.indexOf(OPEN)(cursor.rest), {
      onNone: (): Scanned => ({ kind: "end" }),
      onSome: (index) => scanAt(scan, cursor, index + OPEN.length),
    });

/**
 * Turns the last scan outcome and the types gathered so far into the result: nothing for an invalid
 * expression, an empty list for an empty one.
 */
const finish = (scanned: Scanned, typed: readonly Typed[]): Option.Option<readonly Typed[]> => {
  if (scanned.kind === "invalid") {
    return Option.none();
  }
  if (scanned.kind === "empty") {
    return Option.some([]);
  }
  return Option.some(typed);
};

/**
 * Checks every embedded expression in a workflow string in order and returns their types, or
 * nothing when one of them is invalid.
 */
export const checkExprsIn =
  (env: ExprEnv) =>
  (site: Site) =>
  (text: Text): Option.Option<readonly Typed[]> => {
    const advance = scanNext({ env, site, text });
    const typed: Typed[] = [];
    let scanned = advance({ ...START, rest: text.value });
    while (scanned.kind === "typed") {
      typed.push(scanned.typed);
      scanned = advance(scanned.cursor);
    }
    return finish(scanned, typed);
  };
