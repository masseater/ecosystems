import type { Effect, Option } from "effect";

import type { Project } from "#/config/index.ts";
import type { ScriptParser } from "#/presets/audit-workflows/script.ts";

import type { Config } from "./config-model.ts";
import type { FindingDraft } from "./finding-model.ts";
import type { GitHubClient } from "./github.ts";
import type {
  ActionInput,
  AuditInput,
  DependabotInput,
  NormalJob,
  PreCommitConfigInput,
  PreCommitHooksInput,
  ReusableJob,
  WorkflowInput,
} from "./input-model.ts";
import type { RepoModel } from "./pre-commit-model.ts";
import type { StepView } from "./step.ts";

/** Settings, project and services every audit can draw on while it inspects an input. */
export interface AuditContext {
  readonly config: Config;
  readonly project: Project;
  readonly parseScript: ScriptParser;
  readonly github: Option.Option<GitHubClient>;
}

/** Findings an audit produced for one input, not yet resolved against the document. */
export type Drafts = readonly FindingDraft[];

/** Findings an audit returns, either at once or from an effect when it needs network or parsing. */
export type Produced = Drafts | Effect.Effect<Drafts>;

/** One repository entry of a pre-commit config with its position and the config it came from. */
export interface RepoView {
  readonly index: number;
  readonly model: RepoModel;
  readonly input: PreCommitConfigInput;
}

/**
 * Check of workflows, actions, Dependabot or pre-commit files, with a handler for each kind of
 * input it inspects.
 */
export interface Audit {
  readonly ident: string;
  readonly desc: string;
  readonly workflow?: (workflow: WorkflowInput, context: AuditContext) => Produced;
  readonly normalJob?: (job: NormalJob, context: AuditContext) => Produced;
  readonly reusableJob?: (job: ReusableJob, context: AuditContext) => Produced;
  readonly step?: (step: StepView, context: AuditContext) => Produced;
  readonly action?: (action: ActionInput, context: AuditContext) => Produced;
  readonly dockerAction?: (action: ActionInput, context: AuditContext) => Produced;
  readonly compositeStep?: (step: StepView, context: AuditContext) => Produced;
  readonly dependabot?: (dependabot: DependabotInput, context: AuditContext) => Produced;
  readonly preCommitConfig?: (config: PreCommitConfigInput, context: AuditContext) => Produced;
  readonly preCommitRepo?: (repo: RepoView, context: AuditContext) => Produced;
  readonly preCommitHooks?: (hooks: PreCommitHooksInput, context: AuditContext) => Produced;
  readonly raw?: (input: AuditInput, context: AuditContext) => Produced;
}
