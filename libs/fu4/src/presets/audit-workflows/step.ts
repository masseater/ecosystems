import type { Option } from "effect";

import type { ContextExpr } from "#/presets/expression-tree/index.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

import type { EnvValue, If, LoE, RepositoryUses, Uses } from "./common-model.ts";
import type { SymbolicLocation } from "./finding-model.ts";
import type { ActionInput, AuditInput, NormalJob } from "./input-model.ts";

/** @hime5 fu4.step.capability */
export type Capability = "arbitrary" | "structured" | "fixed";

/** @hime5 fu4.step.step-body-common */
export type StepBodyCommon =
  | {
      readonly type: "uses";
      readonly uses: Uses;
      readonly with: LoE<ReadonlyMap<string, EnvValue>>;
    }
  | { readonly type: "run"; readonly run: string };

/** @hime5 fu4.step.repository-body */
export interface RepositoryBody {
  readonly type: "uses";
  readonly uses: RepositoryUses;
  readonly with: LoE<ReadonlyMap<string, EnvValue>>;
}

export const isRepositoryBody = (body: StepBodyCommon): body is RepositoryBody =>
  body.type === "uses" && body.uses.type === "repository";

/** @hime5 fu4.step.expansion */
export interface Expansion {
  readonly path: string;
  readonly value: string;
  readonly location: SymbolicLocation;
}

/** @hime5 fu4.step.matrix-view */
export interface MatrixView {
  readonly location: SymbolicLocation;
  readonly expansions: readonly Expansion[];
  readonly indirectlyExpanded: Option.Option<SymbolicLocation>;
  readonly indirectInclusions: Option.Option<SymbolicLocation>;
  readonly indirectExclusions: Option.Option<SymbolicLocation>;
}

/** @hime5 fu4.step.step-view */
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
