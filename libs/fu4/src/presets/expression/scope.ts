import type { Option } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import type { ExprType } from "#/presets/expression/types.ts";

export interface TypeEnv {
  readonly vars: Readonly<Record<string, ExprType>>;
  readonly contexts: readonly string[];
  readonly special: readonly string[];
  readonly configVars: Option.Option<readonly string[]>;
}

export interface Scope {
  readonly env: TypeEnv;
  readonly fail: (expr: Expr, message: string) => void;
  readonly check: (expr: Expr) => ExprType;
}

/** @hime5 fu4.expression-scope.config-name Name of the place where users declare configuration variables, shown in errors about undeclared ones. */
export const CONFIG_NAME = "the fu4 section of vite.config.ts";

/** @hime5 fu4.expression-scope.availability-docs Pointer to GitHub's table of where each context is available, appended to availability errors. */
export const AVAILABILITY_DOCS =
  "see https://docs.github.com/en/actions/learn-github-actions/contexts#context-availability for more details";
