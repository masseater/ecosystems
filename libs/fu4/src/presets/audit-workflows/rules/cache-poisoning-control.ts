import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { displayEnv } from "#/presets/audit-workflows/common.ts";
import type { Coordinate, Toggle, Usage } from "#/presets/audit-workflows/coordinate-model.ts";
import { usageOf } from "#/presets/audit-workflows/coordinate.ts";
import { extracted, parseBare } from "#/presets/audit-workflows/expressions.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import {
  commutativeMatches,
  matchesPattern,
  parseExpression,
} from "#/presets/expression-tree/index.ts";
import type { Expr, Spanned } from "#/presets/expression-tree/index.ts";

import { CACHE_AWARE } from "./cache-poisoning-coordinates.ts";

/**
 * Ways a release workflow can be started, which decide whether a cache could be poisoned before it.
 */
export type ReleaseTrigger = "tag-push" | "release-branch-push" | "release-event";

/**
 * Release context a cache step runs in: either the triggers of its workflow or the publishing
 * action that follows.
 */
export type Scenario =
  | { readonly type: "triggers"; readonly triggers: readonly ReleaseTrigger[] }
  | { readonly type: "action"; readonly publisher: StepView };

/**
 * Value of a cache toggle expression as far as tag pushes are concerned: a constant, a tag check,
 * or its negation.
 */
type Control =
  | { readonly type: "bool"; readonly value: boolean }
  | { readonly type: "tag" }
  | { readonly type: "not"; readonly inner: Control };

/**
 * Expression that is true exactly for a tag push, recognized as a tag check in a cache toggle.
 * @hime5 fu4.cache-poisoning-control.tag-push-guard
 */
const TAG_PUSH_GUARD: Expr = Result.getOrThrow(
  parseExpression("github.event_name == 'push' && github.ref_type == 'tag'"),
).expr;

/**
 * Control meaning the toggle is true only on tag pushes.
 * @hime5 fu4.cache-poisoning-control.tag-control
 */
const TAG = { type: "tag" } as const;

/**
 * Ref prefix that marks a tag in a startsWith check on github.ref.
 * @hime5 fu4.cache-poisoning-control.tag-prefix
 */
const TAG_PREFIX = "refs/tags/";

/**
 * Arity of startsWith in a tag check.
 * @hime5 fu4.cache-poisoning-control.startswith-args
 */
const STARTSWITH_ARGS = 2;

/** Matches the github.ref context. */
const isRef = matchesPattern("github.ref");

/** Tells whether an expression is the github.ref context. */
const isRefContext = (spanned: Spanned): boolean =>
  spanned.expr.type === "context" && isRef(spanned.expr);

/** Tells whether an expression is the string literal of the tag ref prefix, in any case. */
const isTagLiteral = (spanned: Spanned): boolean =>
  spanned.expr.type === "literal" &&
  spanned.expr.literal.kind === "string" &&
  Str.toLowerCase(spanned.expr.literal.value) === TAG_PREFIX;

/** Recognizes startsWith(github.ref, 'refs/tags/') arguments. */
const isTagCheck = (args: readonly Spanned[]): boolean => {
  const [lhs, rhs] = args;
  return (
    args.length === STARTSWITH_ARGS &&
    pipe(Option.fromNullishOr(lhs), Option.exists(isRefContext)) &&
    pipe(Option.fromNullishOr(rhs), Option.exists(isTagLiteral))
  );
};

/** Reads a toggle expression as a known control, or nothing when it cannot be understood. */
const controlOf = (spanned: Spanned): Option.Option<Control> => {
  const { expr } = spanned;
  if (expr.type === "literal" && expr.literal.kind === "boolean") {
    return Option.some({ type: "bool", value: expr.literal.value });
  }
  if (expr.type === "not") {
    return pipe(
      controlOf(expr.inner),
      Option.map((inner) => ({ type: "not", inner })),
    );
  }
  if (expr.type === "call" && expr.func === "startswith") {
    return Option.liftPredicate<Control>(TAG, () => isTagCheck(expr.args));
  }
  if (expr.type === "binary" && expr.op === "and") {
    return Option.liftPredicate<Control>(TAG, () => commutativeMatches(expr)(TAG_PUSH_GUARD));
  }
  return Option.none();
};

/** Value a control takes when the workflow runs on a tag push. */
const evalForTagPush = (control: Control): boolean => {
  if (control.type === "bool") {
    return control.value;
  }
  if (control.type === "not") {
    return !evalForTagPush(control.inner);
  }
  return true;
};

/**
 * Raw value given to the boolean field that toggles caching of an action, with whether it opts in
 * or out.
 */
const controlField = (
  coordinate: Coordinate,
  step: StepView,
): Option.Option<readonly [Toggle, string]> => {
  const { body } = step;
  if (
    coordinate.type !== "configurable" ||
    coordinate.control.type !== "field" ||
    coordinate.control.fieldType.type !== "boolean" ||
    body.type !== "uses" ||
    body.with.type !== "literal"
  ) {
    return Option.none();
  }
  const { toggle } = coordinate.control;
  return pipe(
    Option.fromNullishOr(body.with.value.get(coordinate.control.field)),
    Option.map((value) => [toggle, displayEnv(value)] as const),
  );
};

/** Parses a fenced toggle value into a control. */
const parsedControl = ([toggle, raw]: readonly [Toggle, string]): Option.Option<
  readonly [Toggle, Control]
> => {
  if (!extracted(raw).fenced) {
    return Option.none();
  }
  return pipe(
    parseBare(raw),
    Option.flatMap(controlOf),
    Option.map((control) => [toggle, control] as const),
  );
};

/**
 * Tells whether no trigger of the scenario is a release branch push, which is when the toggle can
 * be trusted.
 */
const releaseBranchFree = (scenario: Scenario): boolean =>
  scenario.type === "triggers" &&
  pipe(
    scenario.triggers,
    Arr.every((trigger) => trigger !== "release-branch-push"),
  );

/** Treats conditional caching as enabled once the toggle is known to allow it. */
const enabledUsage = (usage: Usage): Usage => {
  if (usage.type === "conditional") {
    return { type: "enabled", origins: usage.origins };
  }
  return usage;
};

/** Keeps the cache usage only when the toggle leaves caching on during a tag push. */
const applyControl =
  (usage: Usage) =>
  ([toggle, control]: readonly [Toggle, Control]): Option.Option<Usage> =>
    Option.liftPredicate(
      enabledUsage(usage),
      () => evalForTagPush(control) === (toggle === "opt-in"),
    );

/** Settles conditional caching from a tag-push toggle when no release branch push is involved. */
const heuristics =
  (coordinate: Coordinate) =>
  (step: StepView) =>
  (scenario: Scenario) =>
  (usage: Usage): Option.Option<Usage> => {
    if (!releaseBranchFree(scenario)) {
      return Option.some(usage);
    }
    return controlField(coordinate, step).pipe(
      Option.flatMap(parsedControl),
      Option.match({
        onNone: () => Option.some(usage),
        onSome: applyControl(usage),
      }),
    );
  };

/** Pairs a cache-aware coordinate with how the step uses it. */
const usageWith =
  (step: StepView) =>
  (coordinate: Coordinate): Option.Option<readonly [Coordinate, Usage]> =>
    pipe(
      usageOf(coordinate)(step),
      Option.map((usage) => [coordinate, usage] as const),
    );

/**
 * Whether a step uses a cache during the release scenario, after settling toggles that depend on
 * tag pushes.
 */
export const cacheUsage =
  (step: StepView) =>
  (scenario: Scenario): Option.Option<Usage> =>
    pipe(
      CACHE_AWARE,
      Arr.findFirst(usageWith(step)),
      Option.flatMap(([coordinate, usage]) => {
        if (usage.type === "conditional") {
          return heuristics(coordinate)(step)(scenario)(usage);
        }
        return Option.some(usage);
      }),
    );
