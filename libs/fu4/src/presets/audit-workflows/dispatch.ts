import { Array as Arr, Match, Option, pipe } from "effect";

import type { Audit, AuditContext, Produced } from "#/presets/audit-workflows/audit.ts";
import type {
  ActionInput,
  AuditInput,
  NormalJob,
  PreCommitConfigInput,
  WorkflowInput,
} from "#/presets/audit-workflows/input-model.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

import { compositeSteps } from "./action.ts";
import { combined, producedBy } from "./produced.ts";
import { stepView, stepsOf } from "./workflow-steps.ts";
import { jobsOf } from "./workflow.ts";

/** An audit hook for one kind of input, giving findings now or as an effect. */
type Handler<Input> = (input: Input, context: AuditContext) => Produced;

/** Audit hook that finds nothing, used where an audit leaves an input kind alone. */
const none = (): Produced => [];

/** Uses the hook an audit defines for an input kind, or the fallback when it defines none. */
const orElse =
  <Input>(handler: Handler<Input> | undefined, fallback: Handler<Input>): Handler<Input> =>
  (input, context) =>
    Option.match(Option.fromNullishOr(handler), {
      onNone: () => fallback(input, context),
      onSome: (run) => run(input, context),
    });

/** Audits a normal job by running the step hook on each of its steps. */
export const defaultNormalJob =
  (audit: Audit) =>
  (job: NormalJob) =>
  (context: AuditContext): Produced =>
    pipe(
      stepsOf(job),
      producedBy((each) => orElse(audit.step, none)(stepView(each), context)),
    );

/** Audits a workflow by running the normal and reusable job hooks on each job. */
export const defaultWorkflow =
  (audit: Audit) =>
  (workflow: WorkflowInput) =>
  (context: AuditContext): Produced => {
    const normal = orElse(audit.normalJob, (job: NormalJob) =>
      defaultNormalJob(audit)(job)(context),
    );
    const reusable = orElse(audit.reusableJob, none);
    return pipe(
      jobsOf(workflow),
      producedBy((job) => {
        if (job.type === "normal") {
          return normal(job.job, context);
        }
        return reusable(job.job, context);
      }),
    );
  };

/** Hook an audit runs on Docker actions, or nothing when it defines none. */
const dockerOf = (audit: Audit): Handler<ActionInput> => orElse(audit.dockerAction, none);

/**
 * Audits an action by running the Docker hook on a Docker action and the composite step hook on
 * each step.
 */
export const defaultAction =
  (audit: Audit) =>
  (action: ActionInput) =>
  (context: AuditContext): Produced => {
    const composite = orElse(audit.compositeStep, none);
    const steps = Option.getOrElse(compositeSteps(action), (): readonly StepView[] => []);
    const docker = Arr.filter([action], (each) => each.model.runs.type === "docker");
    return combined([
      pipe(
        docker,
        producedBy((each) => dockerOf(audit)(each, context)),
      ),
      pipe(
        steps,
        producedBy((step) => composite(step, context)),
      ),
    ]);
  };

/** Audits a pre-commit config by running the repository hook on each repository entry. */
const defaultPreCommit =
  (audit: Audit): Handler<PreCommitConfigInput> =>
  (config, context) => {
    const repo = orElse(audit.preCommitRepo, none);
    return combined(
      pipe(
        config.model.repos,
        Arr.map((model, index) => repo({ index, model, input: config }, context)),
      ),
    );
  };

/**
 * Routes an input to the audit hook for its kind, falling back to the default walk into jobs, steps
 * or repositories.
 */
const structured = (audit: Audit, context: AuditContext): ((input: AuditInput) => Produced) =>
  Match.type<AuditInput>().pipe(
    Match.discriminatorsExhaustive("kind")({
      workflow: (input) =>
        orElse(audit.workflow, (each: WorkflowInput) => defaultWorkflow(audit)(each)(context))(
          input,
          context,
        ),
      action: (input) =>
        orElse(audit.action, (each: ActionInput) => defaultAction(audit)(each)(context))(
          input,
          context,
        ),
      dependabot: (input) => orElse(audit.dependabot, none)(input, context),
      "pre-commit-config": (input) =>
        orElse(audit.preCommitConfig, defaultPreCommit(audit))(input, context),
      "pre-commit-hooks": (input) => orElse(audit.preCommitHooks, none)(input, context),
    }),
  );

/** Runs an audit on one input, combining its structured hooks with its raw text hook. */
export const runAudit =
  (audit: Audit) =>
  (input: AuditInput) =>
  (context: AuditContext): Produced =>
    combined([structured(audit, context)(input), orElse(audit.raw, none)(input, context)]);
