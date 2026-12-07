import type { Option } from "effect";

import type { Position } from "#/config/index.ts";
import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import type { ExprType, ObjectType } from "#/presets/expression/index.ts";

/**
 * Types of the expression contexts available at a point of a workflow, each absent where GitHub
 * does not provide it.
 */
export interface Vars {
  readonly matrix: Option.Option<ObjectType>;
  readonly steps: Option.Option<ObjectType>;
  readonly needs: Option.Option<ObjectType>;
  readonly secrets: Option.Option<ObjectType>;
  readonly inputs: Option.Option<ObjectType>;
  readonly dispatchInputs: Option.Option<ObjectType>;
  readonly jobs: Option.Option<ObjectType>;
}

/**
 * What an expression check needs: where to report, the configured variable names and the contexts
 * in scope.
 */
export interface ExprEnv {
  readonly fail: Fail;
  readonly configVars: Option.Option<readonly string[]>;
  readonly vars: () => Vars;
}

/** Expression located in a workflow together with the type inferred for it. */
export interface Typed extends Position {
  readonly type: ExprType;
}
