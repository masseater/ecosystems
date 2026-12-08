import { Array as Arr, Boolean as Bool, Option, pipe } from "effect";

import type { Permissions } from "#/presets/audit-workflows/common-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type {
  Job,
  NormalJob,
  ReusableJob,
  WorkflowInput,
} from "#/presets/audit-workflows/input-model.ts";
import type { Capability, MatrixView } from "#/presets/audit-workflows/step.ts";
import type { CallInputType, DispatchInputType } from "#/presets/audit-workflows/workflow-model.ts";

import { keepsRunning } from "./conditions.ts";
import { annotated, keyOnly, rootLocation, withKeys } from "./location.ts";
import { matrixView } from "./matrix.ts";

/**
 * Count of triggers a workflow has when it reacts to exactly one event.
 * @hime5 fu4.workflow.single-trigger-count
 */
const SINGLE = 1;

/**
 * Events that run a workflow with the base repository's privileges while handling content an
 * outsider controls.
 * @hime5 fu4.workflow.dangerous-triggers
 */
export const DANGEROUS_TRIGGERS = ["pull_request_target", "workflow_run", "issue_comment"] as const;

/**
 * Events whose runs may write to the shared Actions cache, so a job under them defaults to writing
 * it.
 * @hime5 fu4.workflow.cache-write-events
 */
const CACHE_WRITE_EVENTS = [
  "push",
  "workflow_dispatch",
  "repository_dispatch",
  "delete",
  "registry_package",
  "page_build",
  "schedule",
] as const;

/** Root of a workflow document, annotated so a finding can point at the workflow as a whole. */
export const workflowLocation = (_workflow: WorkflowInput): SymbolicLocation =>
  rootLocation("this workflow");

/** Tells whether a workflow is triggered by an event. */
export const hasEvent =
  (workflow: WorkflowInput) =>
  (event: string): boolean =>
    workflow.model.on.events.has(event);

/** Points at the event under the on key, highlighting the key when the triggers are a mapping. */
const triggerLocation = (workflow: WorkflowInput, event: string): SymbolicLocation => {
  const parent = withKeys("on")(workflowLocation(workflow));
  const { syntax } = workflow.model.on;
  if (syntax.type === "mapping") {
    return keyOnly(withKeys(event)(parent));
  }
  if (syntax.type === "scalar") {
    return parent;
  }
  return withKeys(syntax.events.indexOf(event))(parent);
};

/** Location of an event under the on key, present only when the workflow listens for that event. */
export const triggerAt =
  (event: string) =>
  (workflow: WorkflowInput): Option.Option<SymbolicLocation> =>
    Option.liftPredicate(triggerLocation(workflow, event), () => hasEvent(workflow)(event));

/** Tells whether a workflow reacts to exactly one event. */
export const hasSingleTrigger = (workflow: WorkflowInput): boolean =>
  workflow.model.on.events.size === SINGLE;

/**
 * Tells whether a workflow can only be called by other workflows, since its sole trigger is
 * workflow_call.
 */
export const isReusableOnly = (workflow: WorkflowInput): boolean =>
  hasEvent(workflow)("workflow_call") && hasSingleTrigger(workflow);

/** Tells whether any trigger of a workflow lets its runs write to the Actions cache. */
export const isCacheWriteTrigger = (workflow: WorkflowInput): boolean =>
  pipe(
    CACHE_WRITE_EVENTS,
    Arr.some((event) => hasEvent(workflow)(event)),
  );

/** How freely a caller can shape a workflow_call input, where only strings carry arbitrary text. */
const callCapability = (type: CallInputType): Capability => {
  if (type === "string") {
    return "arbitrary";
  }
  return "fixed";
};

/**
 * How freely a person dispatching a workflow can shape an input, where only strings carry arbitrary
 * text.
 */
const dispatchCapability = (type: DispatchInputType): Capability => {
  if (type === "string") {
    return "arbitrary";
  }
  return "fixed";
};

/**
 * Combines two capabilities into the most permissive one, so an input reachable both ways is judged
 * by its worst case.
 */
export const unify =
  (left: Capability) =>
  (right: Capability): Capability => {
    if (left === "arbitrary" || right === "arbitrary") {
      return "arbitrary";
    }
    if (left === "structured" || right === "structured") {
      return "structured";
    }
    return left;
  };

/**
 * Capability of a named input across workflow_call and workflow_dispatch, or nothing when neither
 * declares it.
 */
export const workflowInput =
  (workflow: WorkflowInput) =>
  (name: string): Option.Option<Capability> => {
    const call = pipe(
      workflow.model.on.workflowCall,
      Option.flatMap((event) => Option.fromNullishOr(event.inputs.get(name))),
      Option.map(callCapability),
    );
    const dispatch = pipe(
      workflow.model.on.workflowDispatch,
      Option.flatMap((event) => Option.fromNullishOr(event.inputs.get(name))),
      Option.map(dispatchCapability),
    );
    if (Option.isSome(call) && Option.isSome(dispatch)) {
      return Option.some(unify(call.value)(dispatch.value));
    }
    return Option.orElse(call, () => dispatch);
  };

/** Points at a job's entry under jobs, annotated for findings about the job. */
export const jobLocation = (job: NormalJob | ReusableJob): SymbolicLocation =>
  withKeys("jobs", job.id)(annotated("this job")(workflowLocation(job.workflow)));

/**
 * Points at a job's name when it has one, or else only at its key, so a finding highlights a short
 * span.
 */
export const jobLocationWithGrip = (job: NormalJob | ReusableJob): SymbolicLocation => {
  if (Option.isSome(job.model.name)) {
    return withKeys("name")(jobLocation(job));
  }
  return keyOnly(jobLocation(job));
};

/**
 * Jobs of a workflow that can still run, as normal or reusable jobs tied back to their workflow.
 */
export const jobsOf = (workflow: WorkflowInput): readonly Job[] =>
  pipe(
    workflow.model.jobs,
    Arr.filter(([, model]) => keepsRunning(model.if)),
    Arr.map(([id, model]): Job => {
      if (model.type === "normal") {
        return { type: "normal", job: { id, model, workflow } };
      }
      return { type: "reusable", job: { id, model, workflow } };
    }),
  );

/** Jobs of a workflow that run steps themselves, leaving out calls to reusable workflows. */
export const normalJobsOf = (workflow: WorkflowInput): readonly NormalJob[] =>
  Arr.flatMap(jobsOf(workflow), (job) => {
    if (job.type === "normal") {
      return [job.job];
    }
    return [];
  });

/** Permissions a job actually runs with, falling back to the workflow's when the job sets none. */
export const effectivePermissions = (job: NormalJob | ReusableJob): Permissions => {
  if (job.model.permissions.type === "base" && job.model.permissions.base === "default") {
    return job.workflow.model.permissions;
  }
  return job.model.permissions;
};

/**
 * Tells whether a job can mint an OIDC token, either through write-all or an explicit id-token
 * write grant.
 */
export const hasIdToken = (job: NormalJob): boolean => {
  const permissions = effectivePermissions(job);
  if (permissions.type === "base") {
    return permissions.base === "write-all";
  }
  return permissions.permissions.get("id-token") === "write";
};

/** View of a job's strategy matrix with its location, when the job expands into a matrix. */
export const matrixOf = (job: NormalJob): Option.Option<MatrixView> =>
  pipe(
    job.model.strategy,
    Option.flatMap((strategy) => strategy.matrix),
    Option.map((matrix) =>
      matrixView(matrix)(
        pipe(jobLocation(job), withKeys("strategy", "matrix"), annotated("this matrix")),
      ),
    ),
  );

/**
 * Cache mode a job runs under and where it is set, falling back to the workflow and then to the
 * triggers.
 */
export const effectiveCacheMode = (
  job: NormalJob | ReusableJob,
): { readonly mode: string; readonly location: Option.Option<SymbolicLocation> } => {
  if (Option.isSome(job.model.cacheMode)) {
    return {
      mode: job.model.cacheMode.value,
      location: Option.some(withKeys("cache-mode")(jobLocation(job))),
    };
  }
  if (Option.isSome(job.workflow.model.cacheMode)) {
    return {
      mode: job.workflow.model.cacheMode.value,
      location: Option.some(withKeys("cache-mode")(workflowLocation(job.workflow))),
    };
  }
  const mode = Bool.match(isCacheWriteTrigger(job.workflow), {
    onTrue: () => "write",
    onFalse: () => "read",
  });
  return { mode, location: Option.none() };
};
