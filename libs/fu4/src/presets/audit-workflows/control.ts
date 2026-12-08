import { Array as Arr, Boolean as Bool, Match, Option, String as Str, pipe } from "effect";

import type { EnvValue, RepositoryUses } from "#/presets/audit-workflows/common-model.ts";
import type {
  ControlEvaluation,
  ControlExpr,
  ControlOrigin,
  FieldType,
  Verdict,
} from "#/presets/audit-workflows/coordinate-model.ts";
import type { Comment } from "#/presets/audit-workflows/finding-model.ts";

import { displayEnv } from "./common.ts";
import { extracted } from "./expressions.ts";
import { isBefore, parseVersion, versionOfComment } from "./version.ts";
import type { Version } from "./version.ts";

/**
 * Action reference, its comments and its inputs, against which a control expression is evaluated.
 */
export interface ControlSubject {
  readonly uses: RepositoryUses;
  readonly comments: readonly Comment[];
  readonly inputs: ReadonlyMap<string, EnvValue>;
}

/** Control expression that depends on one input field. */
type FieldExpr = Extract<ControlExpr, { readonly type: "field" }>;

/** Joins two evaluations into one, as and or or do. */
type Combine = (left: ControlEvaluation, right: ControlEvaluation) => ControlEvaluation;

/**
 * Origin list blaming the ref in uses for a verdict.
 * @hime5 fu4.control.uses-ref-origins
 */
const USES_REF: readonly ControlOrigin[] = [{ type: "uses-ref" }];

/**
 * Full commit hash, whose version must be read from a comment instead of the ref.
 * @hime5 fu4.control.commit-sha
 */
const COMMIT_SHA = /^[0-9a-fA-F]{40}$/u;

/** Tells whether two origins blame the same thing, comparing fields for inputs and defaults. */
const sameOrigin = (left: ControlOrigin, right: ControlOrigin): boolean => {
  if (
    left.type === right.type &&
    (left.type === "default" || left.type === "input") &&
    (right.type === "default" || right.type === "input")
  ) {
    return left.field === right.field;
  }
  return left.type === right.type;
};

/** Tells whether an origin is not already among a list. */
const isNew =
  (left: readonly ControlOrigin[]) =>
  (origin: ControlOrigin): boolean =>
    !pipe(
      left,
      Arr.some((each) => sameOrigin(each, origin)),
    );

/** Combines two evaluations under a verdict while keeping each origin once. */
const merged =
  (verdict: Verdict): Combine =>
  (left, right) => ({
    verdict,
    origins: [...left.origins, ...pipe(right.origins, Arr.filter(isNew(left.origins)))],
  });

/** Keeps the evaluation having the given verdict, merging both when both have it. */
const prefer =
  (verdict: Verdict) =>
  (left: ControlEvaluation, right: ControlEvaluation): Option.Option<ControlEvaluation> => {
    const onLeft = left.verdict === verdict;
    const onRight = right.verdict === verdict;
    if (onLeft && onRight) {
      return Option.some(merged(verdict)(left, right));
    }
    if (onLeft) {
      return Option.some(left);
    }
    return Option.liftPredicate(right, () => onRight);
  };

/**
 * Builds a logical join where one verdict dominates, then conditional, and otherwise the fallback.
 */
const combine =
  (dominant: Verdict, fallback: Verdict): Combine =>
  (left, right) =>
    pipe(
      prefer(dominant)(left, right),
      Option.orElse(() => prefer("conditional")(left, right)),
      Option.getOrElse(() => merged(fallback)(left, right)),
    );

/** Conjunction of evaluations, where any unmet part fails the whole. */
const and = combine("not-satisfied", "satisfied");

/** Disjunction of evaluations, where any met part satisfies the whole. */
const or = combine("satisfied", "not-satisfied");

/** Flips a definite verdict and leaves a conditional one as it is. */
const negate = (evaluation: ControlEvaluation): ControlEvaluation => {
  if (evaluation.verdict === "satisfied") {
    return { ...evaluation, verdict: "not-satisfied" };
  }
  if (evaluation.verdict === "not-satisfied") {
    return { ...evaluation, verdict: "satisfied" };
  }
  return evaluation;
};

/** Verdict for a definite boolean outcome. */
const verdictOf = (satisfied: boolean): Verdict =>
  Bool.match(satisfied, { onTrue: () => "satisfied", onFalse: () => "not-satisfied" });

/** Version of the used action, from its ref or from the comment beside a pinned commit. */
const versionOf = ({ uses, comments }: ControlSubject): Option.Option<Version> => {
  if (!COMMIT_SHA.test(uses.gitRef)) {
    return parseVersion(uses.gitRef);
  }
  return Arr.findFirst(comments, versionOfComment);
};

/** Keeps a result only when the value is not an expression that is evaluated at run time. */
const unlessFenced =
  (value: string) =>
  (result: boolean): Option.Option<boolean> =>
    Option.liftPredicate(result, () => !extracted(value).fenced);

/** Reads a literal boolean input, treating any other non-expression value as true. */
const booleanValue = (value: string): Option.Option<boolean> => {
  if (value === "true" || value === "false") {
    return Option.some(value === "true");
  }
  return unlessFenced(value)(true);
};

/** Whether an input value turns its control on, by the kind of field. */
const controlValue = (
  fieldType: FieldType,
  value: string,
  empty: boolean,
): Option.Option<boolean> =>
  Match.value(fieldType).pipe(
    Match.discriminatorsExhaustive("type")({
      boolean: () => booleanValue(value),
      "free-string": () => Option.some(!empty),
      exact: ({ items }) => unlessFenced(value)(items.includes(value)),
    }),
  );

/** Verdict from the value a workflow gives an input, or conditional when it is an expression. */
const inputEvaluation =
  (expr: FieldExpr) =>
  (value: EnvValue): ControlEvaluation => {
    const origins: readonly ControlOrigin[] = [{ type: "input", field: expr.field }];
    const empty = value.type === "string" && Str.isEmpty(value.value);
    const control = controlValue(expr.fieldType, displayEnv(value), empty);
    return Option.match(control, {
      onNone: () => ({ verdict: "conditional", origins }),
      onSome: (on) => ({ verdict: verdictOf(on === (expr.toggle === "opt-in")), origins }),
    });
  };

/** Verdict from an input when given, otherwise from the field's default. */
const fieldEvaluation =
  (inputs: ReadonlyMap<string, EnvValue>) =>
  (expr: FieldExpr): ControlEvaluation =>
    Option.match(Option.fromNullishOr(inputs.get(expr.field)), {
      onNone: () => ({
        verdict: verdictOf(expr.satisfiedByDefault),
        origins: [{ type: "default", field: expr.field }],
      }),
      onSome: inputEvaluation(expr),
    });

/** Verdict from whether the action version is below a limit, or conditional when unknown. */
const versionEvaluation =
  (subject: ControlSubject) =>
  (limit: Version): ControlEvaluation =>
    Option.match(versionOf(subject), {
      onNone: () => ({ verdict: "conditional", origins: USES_REF }),
      onSome: (version) => ({ verdict: verdictOf(isBefore(limit)(version)), origins: USES_REF }),
    });

/**
 * Identity of a conjunction, before any part is evaluated.
 * @hime5 fu4.control.satisfied
 */
const SATISFIED: ControlEvaluation = { verdict: "satisfied", origins: [] };

/**
 * Identity of a disjunction, before any part is evaluated.
 * @hime5 fu4.control.not-satisfied
 */
const NOT_SATISFIED: ControlEvaluation = { verdict: "not-satisfied", origins: [] };

/** Decides whether an action use meets a control expression, and which inputs or ref decided it. */
export const evaluateControl =
  (subject: ControlSubject) =>
  (expr: ControlExpr): ControlEvaluation => {
    const evaluate = evaluateControl(subject);
    return Match.value(expr).pipe(
      Match.discriminatorsExhaustive("type")({
        "version-less-than": ({ version }) => versionEvaluation(subject)(version),
        field: fieldEvaluation(subject.inputs),
        all: ({ exprs }) => Arr.reduce(exprs, SATISFIED, (acc, each) => and(acc, evaluate(each))),
        any: ({ exprs }) =>
          Arr.reduce(exprs, NOT_SATISFIED, (acc, each) => or(acc, evaluate(each))),
        not: (each) => negate(evaluate(each.expr)),
      }),
    );
  };
