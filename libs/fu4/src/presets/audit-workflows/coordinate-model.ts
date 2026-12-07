import type { UsesPattern } from "#/presets/audit-workflows/uses.ts";
import type { Version } from "#/presets/audit-workflows/version.ts";

/**
 * Where the setting that turns an action feature on came from: an input default, an explicit input,
 * the uses ref, or a with expression.
 */
export type ControlOrigin =
  | { readonly type: "default"; readonly field: string }
  | { readonly type: "input"; readonly field: string }
  | { readonly type: "uses-ref" }
  | { readonly type: "with-expression" };

/**
 * Outcome of evaluating an action's control: on, off, or dependent on values known only at run
 * time.
 */
export type Verdict = "satisfied" | "not-satisfied" | "conditional";

/** Outcome of a control together with the places that decided it. */
export interface ControlEvaluation {
  readonly verdict: Verdict;
  readonly origins: readonly ControlOrigin[];
}

/** Kind of value an action input takes, deciding how its text is read as on or off. */
export type FieldType =
  | { readonly type: "boolean" }
  | { readonly type: "free-string" }
  | { readonly type: "exact"; readonly items: readonly string[] };

/** Whether setting an action input turns a feature on or turns it off. */
export type Toggle = "opt-in" | "opt-out";

/**
 * Condition on an action's version and inputs under which a feature, such as a cache, is active.
 */
export type ControlExpr =
  | { readonly type: "version-less-than"; readonly version: Version }
  | {
      readonly type: "field";
      readonly toggle: Toggle;
      readonly field: string;
      readonly fieldType: FieldType;
      readonly satisfiedByDefault: boolean;
    }
  | { readonly type: "all"; readonly exprs: readonly ControlExpr[] }
  | { readonly type: "any"; readonly exprs: readonly ControlExpr[] }
  | { readonly type: "not"; readonly expr: ControlExpr };

/**
 * An action whose use matters to an audit, either always or only when its control condition holds.
 */
export type Coordinate =
  | { readonly type: "configurable"; readonly pattern: UsesPattern; readonly control: ControlExpr }
  | { readonly type: "fixed"; readonly pattern: UsesPattern };

/**
 * How a step uses the feature a coordinate describes: always, enabled by its inputs, or possibly at
 * run time.
 */
export type Usage =
  | { readonly type: "enabled"; readonly origins: readonly ControlOrigin[] }
  | { readonly type: "conditional"; readonly origins: readonly ControlOrigin[] }
  | { readonly type: "always" };
