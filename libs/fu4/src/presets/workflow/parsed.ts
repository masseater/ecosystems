import type { Position, Source } from "#/config/index.ts";
import { optional } from "#/presets/record/index.ts";
import { parseWorkflow } from "#/presets/workflow/parse.ts";

import type { Workflow } from "./job-types.ts";

/** @hime5 fu4.parsed.problem */
export interface Problem extends Position {
  readonly message: string;
}

/** @hime5 fu4.parsed.parsed-workflow */
export interface ParsedWorkflow {
  readonly workflow?: Workflow;
  readonly errors: readonly Problem[];
}

/** @hime5 fu4.parsed.parse-cache */
const parsed = new WeakMap<Source, ParsedWorkflow>();

const parse = (source: Source): ParsedWorkflow => {
  const errors: Problem[] = [];
  const workflow = parseWorkflow({
    error: (at, message) => {
      errors.push({ line: at.line, column: at.column, message });
    },
  })(source);
  return { errors, ...optional("workflow")(workflow) };
};

export const workflowOf = (source: Source): ParsedWorkflow =>
  parsed.getOrInsertComputed(source, () => parse(source));
