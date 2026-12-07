import { Function as Fn, Option, Record as Rec } from "effect";

import type { Position, Rule, RuleContext } from "#/config/index.ts";
import { workflowOf } from "#/presets/workflow/index.ts";
import type { Job, Step, Workflow, Event } from "#/presets/workflow/index.ts";
import { defineRule } from "#/rule/index.ts";

/**
 * Callbacks a workflow rule receives while walking a workflow, before and after each job and for
 * every step.
 */
export interface Visitor {
  readonly workflowPre: (workflow: Workflow) => void;
  readonly jobPre: (job: Job) => void;
  readonly step: (step: Step) => void;
  readonly jobPost: (job: Job) => void;
  readonly workflowPost: (workflow: Workflow) => void;
}

/**
 * Visitor whose callbacks all do nothing, spread by rules that only care about some of the walk.
 * @hime5 fu4.check-workflows.noop-visitor
 */
export const NOOP: Visitor = {
  workflowPre: Fn.constVoid,
  jobPre: Fn.constVoid,
  step: Fn.constVoid,
  jobPost: Fn.constVoid,
  workflowPost: Fn.constVoid,
};

/** Reports a finding at a position in the workflow file with a message. */
export type Fail = (at: Position, message: string) => void;

/** Runs a check on every trigger event a workflow declares under its on key. */
export const eachEvent =
  (check: (event: Event) => void) =>
  (workflow: Workflow): void => {
    for (const event of Option.getOrElse(Option.fromNullishOr(workflow.on), () => [])) {
      check(event);
    }
  };

/**
 * Definition of a rule that inspects GitHub Actions workflows: its description, docs link and the
 * visitor it builds for each file.
 */
export interface WorkflowRule {
  readonly description: string;
  readonly docs?: string | undefined;
  readonly visitor: (fail: Fail, context: RuleContext) => Visitor;
}

/** Walks one job, calling the visitor before the job, for each of its steps and after it. */
const visitJob = (visitor: Visitor, job: Job): void => {
  visitor.jobPre(job);
  for (const step of Option.getOrElse(Option.fromNullishOr(job.steps), () => [])) {
    visitor.step(step);
  }
  visitor.jobPost(job);
};

/**
 * Walks a whole workflow in order, calling the visitor around the workflow and for each job in it.
 */
const visit = (visitor: Visitor, workflow: Workflow): void => {
  visitor.workflowPre(workflow);
  for (const job of Option.fromNullishOr(workflow.jobs).pipe(
    Option.getOrElse(() => ({})),
    Rec.values,
  )) {
    visitJob(visitor, job);
  }
  visitor.workflowPost(workflow);
};

/**
 * Turns a workflow rule definition into a lint rule that parses workflow files and reports through
 * the visitor.
 */
export const workflowRule = (rule: WorkflowRule): Rule =>
  defineRule({
    meta: { description: rule.description, docs: rule.docs, kinds: ["workflow"] },
    check: (context) => {
      for (const workflow of Option.toArray(
        Option.fromNullishOr(workflowOf(context.source).workflow),
      )) {
        const fail: Fail = (at, message) => {
          context.report({ line: at.line, column: at.column, message });
        };
        visit(rule.visitor(fail, context), workflow);
      }
    },
  });
