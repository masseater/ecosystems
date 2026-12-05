import { Function as Fn, Option, Record as Rec } from "effect";

import { workflowOf } from "#/app/presets/entities/workflow/index.ts";
import type { Job, Step, Workflow, Event } from "#/app/presets/entities/workflow/index.ts";
import { defineRule } from "#/entities/rule/index.ts";
import type { Position, Rule, RuleContext } from "#/shared/config/index.ts";

export interface Visitor {
  readonly workflowPre: (workflow: Workflow) => void;
  readonly jobPre: (job: Job) => void;
  readonly step: (step: Step) => void;
  readonly jobPost: (job: Job) => void;
  readonly workflowPost: (workflow: Workflow) => void;
}

export const NOOP: Visitor = {
  workflowPre: Fn.constVoid,
  jobPre: Fn.constVoid,
  step: Fn.constVoid,
  jobPost: Fn.constVoid,
  workflowPost: Fn.constVoid,
};

export type Fail = (at: Position, message: string) => void;

export const eachEvent =
  (check: (event: Event) => void) =>
  (workflow: Workflow): void => {
    for (const event of Option.getOrElse(Option.fromNullishOr(workflow.on), () => [])) {
      check(event);
    }
  };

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
