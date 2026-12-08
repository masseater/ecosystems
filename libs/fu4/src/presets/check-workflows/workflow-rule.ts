import { Function as Fn, Option, Record as Rec } from "effect";

import type { Position, Rule, RuleContext } from "#/config/index.ts";
import { workflowOf } from "#/presets/workflow/index.ts";
import type { Job, Step, Workflow, Event } from "#/presets/workflow/index.ts";
import { defineRule } from "#/rule/index.ts";

/** @hime5 fu4.check-workflows.visitor */
export interface Visitor {
  readonly workflowPre: (workflow: Workflow) => void;
  readonly jobPre: (job: Job) => void;
  readonly step: (step: Step) => void;
  readonly jobPost: (job: Job) => void;
  readonly workflowPost: (workflow: Workflow) => void;
}

/** @hime5 fu4.check-workflows.noop-visitor */
export const NOOP: Visitor = {
  workflowPre: Fn.constVoid,
  jobPre: Fn.constVoid,
  step: Fn.constVoid,
  jobPost: Fn.constVoid,
  workflowPost: Fn.constVoid,
};

/** @hime5 fu4.check-workflows.fail */
export type Fail = (at: Position, message: string) => void;

export const eachEvent =
  (check: (event: Event) => void) =>
  (workflow: Workflow): void => {
    for (const event of Option.getOrElse(Option.fromNullishOr(workflow.on), () => [])) {
      check(event);
    }
  };

/** @hime5 fu4.check-workflows.workflow-rule */
export interface WorkflowRule {
  readonly description: string;
  readonly docs?: string | undefined;
  readonly visitor: (fail: Fail, context: RuleContext) => Visitor;
}

const visitJob = (visitor: Visitor, job: Job): void => {
  visitor.jobPre(job);
  for (const step of Option.getOrElse(Option.fromNullishOr(job.steps), () => [])) {
    visitor.step(step);
  }
  visitor.jobPost(job);
};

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
