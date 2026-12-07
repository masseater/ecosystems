import type { Option } from "effect";

import type { ContextExpr } from "#/presets/expression-tree/index.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

import type { EnvValue, If, LoE, RepositoryUses, Uses } from "./common-model.ts";
import type { SymbolicLocation } from "./finding-model.ts";
import type { ActionInput, AuditInput, NormalJob } from "./input-model.ts";

/** How freely an action input can be set: any value, a structured value or a fixed one. */
export type Capability = "arbitrary" | "structured" | "fixed";

/** What a step does: call an action with inputs or run a shell script. */
export type StepBodyCommon =
  | {
      readonly type: "uses";
      readonly uses: Uses;
      readonly with: LoE<ReadonlyMap<string, EnvValue>>;
    }
  | { readonly type: "run"; readonly run: string };

/** A step that calls an action from a repository. */
export interface RepositoryBody {
  readonly type: "uses";
  readonly uses: RepositoryUses;
  readonly with: LoE<ReadonlyMap<string, EnvValue>>;
}

/** Narrows a step to one that calls an action from a repository. */
export const isRepositoryBody = (body: StepBodyCommon): body is RepositoryBody =>
  body.type === "uses" && body.uses.type === "repository";

/** One value a matrix path takes, and where it is written. */
export interface Expansion {
  readonly path: string;
  readonly value: string;
  readonly location: SymbolicLocation;
}

/** What a job's matrix gives each path, and where its values come from expressions instead. */
export interface MatrixView {
  readonly location: SymbolicLocation;
  readonly expansions: readonly Expansion[];
  readonly indirectlyExpanded: Option.Option<SymbolicLocation>;
  readonly indirectInclusions: Option.Option<SymbolicLocation>;
  readonly indirectExclusions: Option.Option<SymbolicLocation>;
}

/**
 * A step of a workflow or a composite action as the audits see it, with its job, matrix and
 * lookups.
 */
export interface StepView {
  readonly kind: "workflow" | "composite";
  readonly input: AuditInput;
  readonly document: Document;
  readonly order: readonly number[];
  readonly name: Option.Option<string>;
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
  readonly body: StepBodyCommon;
  readonly location: SymbolicLocation;
  readonly locationWithGrip: SymbolicLocation;
  readonly matrix: Option.Option<MatrixView>;
  readonly envIsStatic: (context: ContextExpr) => boolean;
  readonly shell: () => Option.Option<readonly [string, SymbolicLocation]>;
  readonly getInput: (name: string) => Option.Option<Capability>;
  readonly job: Option.Option<NormalJob>;
  readonly action: Option.Option<ActionInput>;
  readonly index: number;
}
