import type { UsesPattern } from "#/presets/audit-workflows/uses.ts";
import type { Version } from "#/presets/audit-workflows/version.ts";

/** @hime5 fu4.coordinate-model.control-origin */
export type ControlOrigin =
  | { readonly type: "default"; readonly field: string }
  | { readonly type: "input"; readonly field: string }
  | { readonly type: "uses-ref" }
  | { readonly type: "with-expression" };

/** @hime5 fu4.coordinate-model.verdict */
export type Verdict = "satisfied" | "not-satisfied" | "conditional";

/** @hime5 fu4.coordinate-model.control-evaluation */
export interface ControlEvaluation {
  readonly verdict: Verdict;
  readonly origins: readonly ControlOrigin[];
}

/** @hime5 fu4.coordinate-model.field-type */
export type FieldType =
  | { readonly type: "boolean" }
  | { readonly type: "free-string" }
  | { readonly type: "exact"; readonly items: readonly string[] };

/** @hime5 fu4.coordinate-model.toggle */
export type Toggle = "opt-in" | "opt-out";

/** @hime5 fu4.coordinate-model.control-expr */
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

/** @hime5 fu4.coordinate-model.coordinate */
export type Coordinate =
  | { readonly type: "configurable"; readonly pattern: UsesPattern; readonly control: ControlExpr }
  | { readonly type: "fixed"; readonly pattern: UsesPattern };

/** @hime5 fu4.coordinate-model.usage */
export type Usage =
  | { readonly type: "enabled"; readonly origins: readonly ControlOrigin[] }
  | { readonly type: "conditional"; readonly origins: readonly ControlOrigin[] }
  | { readonly type: "always" };
