import { Array as Arr, Boolean as Bool, Match, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { conditionBare } from "#/presets/audit-workflows/bare.ts";
import { parseBare } from "#/presets/audit-workflows/expressions.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Severity } from "#/presets/audit-workflows/finding-model.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import { jobConditions } from "#/presets/audit-workflows/workflow-steps.ts";
import { childOf } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Spanned } from "#/presets/expression-tree/index.ts";

/**
 * Identifier and summary of the audit for contains() conditions an attacker can satisfy.
 * @hime5 fu4.unsound-contains.meta
 */
const meta = { ident: "unsound-contains", desc: "unsound contains condition" } as const;

/**
 * Contexts whose values an attacker can choose, which make a bypassable contains() check severe.
 * @hime5 fu4.unsound-contains.user-controllable
 */
const USER_CONTROLLABLE = Arr.map(
  [
    "env",
    "github.actor",
    "github.base_ref",
    "github.head_ref",
    "github.ref",
    "github.ref_name",
    "github.sha",
    "github.triggering_actor",
    "inputs",
  ],
  childOf,
);

/** Contexts tested by a bypassable contains() call, each with its source text. */
type Found = readonly (readonly [ContextExpr, string])[];

/**
 * Tells whether an expression is a string literal, the haystack that makes contains() a substring
 * test.
 */
const isStringLiteral = (spanned: Spanned): boolean =>
  spanned.expr.type === "literal" && spanned.expr.literal.kind === "string";

/** Exactly two call arguments. */
type Pair = readonly [Spanned, Spanned];

/** Pairs a first argument with the only remaining one, if exactly one remains. */
const pairWith =
  (first: Spanned) =>
  (rest: readonly Spanned[]): Option.Option<Pair> =>
    Arr.match(rest, {
      onEmpty: () => Option.none(),
      onNonEmpty: ([second, ...more]) => {
        const pair: Pair = [first, second];
        return Option.liftPredicate(pair, () => Arr.isReadonlyArrayEmpty(more));
      },
    });

/** Reads call arguments as a pair when there are exactly two. */
const pairOf = (args: readonly Spanned[]): Option.Option<Pair> =>
  Arr.match(args, {
    onEmpty: () => Option.none(),
    onNonEmpty: ([first, ...rest]) => pairWith(first)(rest),
  });

/** Records the second contains() argument when it is a context. */
const contextAt = (second: Spanned): Found => {
  if (second.expr.type !== "context") {
    return [];
  }
  return [[second.expr, second.origin.raw]];
};

/** Finds the context tested by a contains() call whose haystack is a string literal. */
const containsCheck = (args: readonly Spanned[]): Found =>
  pipe(
    pairOf(args),
    Option.filter(([first]) => isStringLiteral(first)),
    Option.map(([, second]) => contextAt(second)),
    Option.getOrElse((): Found => []),
  );

/** Leaf expressions that hold no contains() call. */
const none = (): Found => [];

/** Collects every bypassable contains() context anywhere in an expression tree. */
const walk = (spanned: Spanned): Found =>
  Match.value(spanned.expr).pipe(
    Match.discriminatorsExhaustive("type")({
      literal: none,
      star: none,
      identifier: none,
      call: (expr) => {
        const found = containsCheck(expr.args);
        if (expr.func === "contains" && Arr.isReadonlyArrayNonEmpty(found)) {
          return found;
        }
        return pipe(expr.args, Arr.flatMap(walk));
      },
      context: (expr) => pipe(expr.parts, Arr.flatMap(walk)),
      index: (expr) => walk(expr.inner),
      not: (expr) => walk(expr.inner),
      binary: (expr) => [...walk(expr.lhs), ...walk(expr.rhs)],
    }),
  );

/** High when an attacker controls the tested context, informational otherwise. */
const severityOf = (context: ContextExpr): Severity =>
  Bool.match(
    pipe(
      USER_CONTROLLABLE,
      Arr.some((test) => test(context)),
    ),
    { onTrue: () => "high", onFalse: () => "informational" },
  );

/** Severity and text of each bypassable contains() check in a condition. */
const unsound = (raw: string): readonly (readonly [Severity, string])[] =>
  pipe(
    parseBare(conditionBare(raw)),
    Option.toArray,
    Arr.flatMap(walk),
    Arr.map(([context, text]) => [severityOf(context), text] as const),
  );

/**
 * Audit that flags job and step conditions using contains() on a string, which a crafted substring
 * passes.
 * @hime5 fu4.unsound-contains.audit
 */
export const unsoundContains: Audit = {
  ...meta,
  normalJob: (job) =>
    Arr.flatMap(jobConditions(job), ([condition, location]) => {
      if (condition.type === "expr") {
        return Arr.map(unsound(condition.raw), ([level, context]) =>
          pipe(
            finding(meta),
            severity(level),
            confidence(SEVERITY.high),
            atPath(
              location,
              withKeys("if"),
              primary,
              annotated(
                `contains(..) condition can be bypassed if attacker can control '${context}'`,
              ),
            ),
          ),
        );
      }
      return [];
    }),
};
