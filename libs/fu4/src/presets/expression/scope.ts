import type { Option } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import type { ExprType } from "#/presets/expression/types.ts";

/**
 * What a workflow key allows in expressions: variable types, available contexts, special functions
 * and the variables named in config.
 */
export interface TypeEnv {
  readonly vars: Readonly<Record<string, ExprType>>;
  readonly contexts: readonly string[];
  readonly special: readonly string[];
  readonly configVars: Option.Option<readonly string[]>;
}

/**
 * Checking environment for one expression, with a way to report errors and to type check
 * sub-expressions.
 */
export interface Scope {
  readonly env: TypeEnv;
  readonly fail: (expr: Expr, message: string) => void;
  readonly check: (expr: Expr) => ExprType;
}

/**
 * Name of the place where users declare configuration variables, shown in errors about undeclared
 * ones.
 * @hime5 fu4.expression-scope.config-name
 */
export const CONFIG_NAME = "the fu4 section of vite.config.ts";

/**
 * Pointer to GitHub's table of where each context is available, appended to availability errors.
 * @hime5 fu4.expression-scope.availability-docs
 */
export const AVAILABILITY_DOCS =
  "see https://docs.github.com/en/actions/learn-github-actions/contexts#context-availability for more details";
