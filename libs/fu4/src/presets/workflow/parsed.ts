import type { Position, Source } from "#/config/index.ts";
import { optional } from "#/presets/record/index.ts";
import { parseWorkflow } from "#/presets/workflow/parse.ts";

import type { Workflow } from "./job-types.ts";

/** A syntax or schema error found while parsing a workflow file, with its position. */
export interface Problem extends Position {
  readonly message: string;
}

/**
 * Result of parsing a workflow file: the workflow model when it could be built and the errors
 * found.
 */
export interface ParsedWorkflow {
  readonly workflow?: Workflow;
  readonly errors: readonly Problem[];
}

/**
 * Cache of each source's parse result, so every workflow rule reuses one parse.
 * @hime5 fu4.parsed.parse-cache
 */
const parsed = new WeakMap<Source, ParsedWorkflow>();

/** Parses a workflow source while collecting every error reported along the way. */
const parse = (source: Source): ParsedWorkflow => {
  const errors: Problem[] = [];
  const workflow = parseWorkflow({
    error: (at, message) => {
      errors.push({ line: at.line, column: at.column, message });
    },
  })(source);
  return { errors, ...optional("workflow")(workflow) };
};

/** Returns the cached parse of a workflow source, parsing it on first use. */
export const workflowOf = (source: Source): ParsedWorkflow =>
  parsed.getOrInsertComputed(source, () => parse(source));
