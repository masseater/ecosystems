import { quote } from "#/presets/text/index.ts";
import type { Job, WorkflowCall } from "#/presets/workflow/job-types.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { Handler } from "./fold.ts";
import type { Entry } from "./mapping.ts";
import { parseCallValues } from "./runner.ts";
import { parseString } from "./scalar.ts";
import { parseStringSequence } from "./sequence.ts";
import type { Sink } from "./sink.ts";

/**
 * Job being read together with its reusable-workflow call, remembering the first key that made it a
 * steps job or a call job so a job using both kinds can be reported.
 */
export interface JobState {
  readonly job: Job;
  readonly call: WorkflowCall;
  readonly stepsOnly?: Text;
  readonly callOnly?: Text;
}

/** Lifts a reader of job keys into one that updates the job part of the parse state. */
export const forJob =
  (handler: Handler<Job>): Handler<JobState> =>
  (state, entry) => ({ ...state, job: handler(state.job, entry) });

/**
 * Lifts a reader of job keys allowed only in a steps job, recording the key so a conflict with a
 * reusable call can point at it.
 */
export const stepsOnly =
  (handler: Handler<Job>): Handler<JobState> =>
  (state, entry) => ({ ...forJob(handler)(state, entry), stepsOnly: entry.key });

/**
 * Lifts a reader of keys allowed only in a job that calls a reusable workflow, recording the key so
 * a conflict with steps can point at it.
 */
export const callOnly =
  (handler: Handler<WorkflowCall>): Handler<JobState> =>
  (state, entry) => ({ ...state, call: handler(state.call, entry), callOnly: entry.key });

/** Reads the jobs a job waits for, accepting either one job id or a list of them. */
export const needs =
  (sink: Sink) =>
  (entry: Entry): readonly Text[] => {
    if (entry.value.kind === "scalar") {
      return [parseString(sink)(entry.value, false)];
    }
    return parseStringSequence(sink)({
      section: "needs",
      node: entry.value,
      allowEmpty: false,
      allowElementEmpty: false,
    });
  };

/**
 * Reads the secrets passed to a reusable workflow, either as a mapping or as the word inherit, and
 * reports any other string.
 */
export const callSecrets =
  (sink: Sink): Handler<WorkflowCall> =>
  (call, entry) => {
    const node = entry.value;
    if (node.kind !== "scalar") {
      return { ...call, secrets: parseCallValues(sink)("secrets", node) };
    }
    if (node.value === "inherit") {
      return { ...call, inheritSecrets: true };
    }
    sink.error(
      node,
      `expected mapping node for secrets or "inherit" string node but found ${quote(node.value)} node`,
    );
    return call;
  };

/** Job with no keys read yet, placed at its id, which the key readers fill in. */
export const emptyJob = (id: Text): Job => ({
  id,
  needs: [],
  outputs: {},
  line: id.line,
  column: id.column,
});
