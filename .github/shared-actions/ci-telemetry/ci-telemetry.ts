import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { env, field, run, stringField } from "../shared/runner.ts";
import type { Span, Step } from "./log-spans.ts";
import { spansOfLog } from "./log-spans.ts";

/**
 * jq program that keeps finished jobs of the run and only the job and step fields the trace needs,
 * one JSON object per line.
 * @hime5 ecosystems.ci-telemetry.jobs-filter
 */
const JOBS_FILTER = `.jobs[] | select(.completed_at != null) | {id: (.id | tostring), name, conclusion,
  created_at, started_at, completed_at, runner_name: (.runner_name // ""), workflow_name, head_sha,
  head_branch: (.head_branch // ""),
  steps: [.steps[]? | select(.started_at != null and .completed_at != null)
    | {name, conclusion, started_at, completed_at}]}`;

/**
 * Hex length of an OTLP trace id, 16 bytes.
 * @hime5 ecosystems.ci-telemetry.trace-id-length
 */
const TRACE_ID_LENGTH = 32;

/**
 * Hex length of an OTLP span id, 8 bytes.
 * @hime5 ecosystems.ci-telemetry.span-id-length
 */
const SPAN_ID_LENGTH = 16;

/**
 * Index where hashed ids are cut from and where the earliest job start is read.
 * @hime5 ecosystems.ci-telemetry.id-start
 */
const ID_START = 0;

/**
 * Factor turning epoch milliseconds from GitHub timestamps into OTLP nanoseconds.
 * @hime5 ecosystems.ci-telemetry.nanos-per-milli
 */
const NANOS_PER_MILLI = 1_000_000n;

/**
 * OTLP status code marking a failed span.
 * @hime5 ecosystems.ci-telemetry.status-error
 */
const STATUS_ERROR = 2;

/**
 * OTLP status code left on spans that did not fail.
 * @hime5 ecosystems.ci-telemetry.status-unset
 */
const STATUS_UNSET = 0;

/**
 * OTLP span kind given to every run, job and step span.
 * @hime5 ecosystems.ci-telemetry.kind-internal
 */
const KIND_INTERNAL = 1;

/**
 * Index reading the latest job completion time as the end of the run.
 * @hime5 ecosystems.ci-telemetry.last
 */
const LAST = -1;

/**
 * Key of the root span of the workflow run, which job spans name as their parent.
 * @hime5 ecosystems.ci-telemetry.run-key
 */
const RUN = "run";

/**
 * Maps GitHub conclusions to the semantic-convention task result names where the two differ.
 * @hime5 ecosystems.ci-telemetry.results
 */
const RESULTS: Readonly<Record<string, string>> = {
  cancelled: "cancellation",
  timed_out: "timeout",
};

/**
 * Owner and name of the repository whose run is recorded.
 * @hime5 ecosystems.ci-telemetry.repository
 */
const repository = env("GITHUB_REPOSITORY");

/**
 * Workflow run whose jobs become spans.
 * @hime5 ecosystems.ci-telemetry.run-id
 */
const runId = env("GITHUB_RUN_ID");

/**
 * Attempt of the run being recorded, since a rerun has its own jobs.
 * @hime5 ecosystems.ci-telemetry.attempt
 */
const attempt = env("GITHUB_RUN_ATTEMPT");

/**
 * GitHub token used to read jobs and logs through gh.
 * @hime5 ecosystems.ci-telemetry.token
 */
const token = env("GH_TOKEN");

/**
 * GitHub web origin used to build run and repository URLs.
 * @hime5 ecosystems.ci-telemetry.server
 */
const server = env("GITHUB_SERVER_URL");

/**
 * Web address of the run attempt, recorded on spans and hashed into ids so they are stable per
 * attempt.
 * @hime5 ecosystems.ci-telemetry.run-url
 */
const runUrl = `${server}/${repository}/actions/runs/${runId}/attempts/${attempt}`;

/** Derives a deterministic trace or span id by hashing the run address with a span key. */
const idOf = (key: string, length: number): string =>
  createHash("sha256").update(`${runUrl}/${key}`).digest("hex").slice(ID_START, length);

/** Converts a GitHub timestamp to Unix nanoseconds for OTLP. */
const nanosOf = (time: string): bigint => BigInt(Date.parse(time)) * NANOS_PER_MILLI;

/** Translates a GitHub conclusion into the semantic-convention result value. */
const resultOf = (conclusion: string): string => RESULTS[conclusion] ?? conclusion;

/** Reads the timed steps of a job with their conclusions and start and end times. */
const stepsOf = (job: unknown): readonly Step[] => {
  const steps = field(job, "steps");
  if (!Array.isArray(steps)) {
    return [];
  }
  return steps.map((step: unknown) => ({
    name: stringField(step, "name"),
    conclusion: stringField(step, "conclusion"),
    start: nanosOf(stringField(step, "started_at")),
    end: nanosOf(stringField(step, "completed_at")),
  }));
};

/**
 * Downloads the log of a job so commands inside its steps can become spans, giving nothing for
 * skipped jobs or missing logs.
 */
const logOf = (job: unknown): string => {
  const id = stringField(job, "id");
  if (stringField(job, "conclusion") === "skipped") {
    return "";
  }
  try {
    return run(
      "gh",
      ["api", "--allow-escape-sequences", `repos/${repository}/actions/jobs/${id}/logs`],
      {
        env: { GH_TOKEN: token },
      },
    );
  } catch {
    console.log(`::notice::job ${id} has no log to read`);
    return "";
  }
};

/**
 * Turns one job into spans for its queue wait, its run, its steps and the commands found in its
 * log.
 */
const spansOfJob = (job: unknown): readonly Span[] => {
  const id = stringField(job, "id");
  const name = stringField(job, "name");
  const conclusion = stringField(job, "conclusion");
  const steps = stepsOf(job);
  const jobSpan: Span = {
    key: `job/${id}`,
    parent: RUN,
    name,
    start: nanosOf(stringField(job, "started_at")),
    end: nanosOf(stringField(job, "completed_at")),
    attributes: {
      "cicd.pipeline.task.name": name,
      "cicd.pipeline.task.run.id": id,
      "cicd.pipeline.task.run.url.full": `${runUrl}/job/${id}`,
      "cicd.pipeline.task.run.result": resultOf(conclusion),
      "cicd.worker.name": stringField(job, "runner_name"),
    },
    failed: conclusion === "failure",
  };
  const stepSpans = steps.map((step, index): Span => ({
    key: `${jobSpan.key}/step/${String(index)}`,
    parent: jobSpan.key,
    name: step.name,
    start: step.start,
    end: step.end,
    attributes: { "github.step.conclusion": step.conclusion },
    failed: step.conclusion === "failure",
  }));
  const queued: Span = {
    key: `${jobSpan.key}/queued`,
    parent: RUN,
    name: `${name} (queued)`,
    start: nanosOf(stringField(job, "created_at")),
    end: jobSpan.start,
    attributes: { "cicd.pipeline.task.name": name, "cicd.pipeline.task.run.id": id },
    failed: false,
  };
  return [queued, jobSpan, ...stepSpans, ...spansOfLog(jobSpan.key, steps, logOf(job))];
};

/** Decides the run failed when any top-level job span failed. */
const resultOfRun = (spans: readonly Span[]): string => {
  if (spans.some((span) => span.parent === RUN && span.failed)) {
    return "failure";
  }
  return "success";
};

/** Wraps an attribute value in the OTLP JSON shape for integers or strings. */
const valueOf = (value: string | number): unknown => {
  if (typeof value === "number") {
    return { intValue: String(value) };
  }
  return { stringValue: value };
};

/** Encodes an attribute record as an OTLP key and value list. */
const attributesOf = (attributes: Readonly<Record<string, string | number>>): readonly unknown[] =>
  Object.entries(attributes).map(([key, value]) => ({ key, value: valueOf(value) }));

/** Picks the OTLP status code from whether a span failed. */
const statusOf = (span: Span): number => {
  if (span.failed) {
    return STATUS_ERROR;
  }
  return STATUS_UNSET;
};

/**
 * Encodes a span as OTLP JSON within the trace, linking it to its parent span id when it has one.
 */
const exported = (traceId: string, span: Span): unknown => {
  const body = {
    traceId,
    spanId: idOf(span.key, SPAN_ID_LENGTH),
    name: span.name,
    kind: KIND_INTERNAL,
    startTimeUnixNano: String(span.start),
    endTimeUnixNano: String(span.end),
    attributes: attributesOf(span.attributes),
    status: { code: statusOf(span) },
  };
  if (span.parent === undefined) {
    return body;
  }
  return { ...body, parentSpanId: idOf(span.parent, SPAN_ID_LENGTH) };
};

/**
 * Finished jobs of the run attempt, read page by page from the GitHub API.
 * @hime5 ecosystems.ci-telemetry.jobs
 */
const jobs = run(
  "gh",
  [
    "api",
    "--paginate",
    `repos/${repository}/actions/runs/${runId}/attempts/${attempt}/jobs`,
    "--jq",
    JOBS_FILTER,
  ],
  { env: { GH_TOKEN: token } },
)
  .split("\n")
  .filter((line) => line !== "")
  .map((line): unknown => JSON.parse(line));

/**
 * First finished job, which supplies the workflow name and head branch and commit; its absence
 * means there is nothing to record.
 */
const [first] = jobs;
if (first === undefined) {
  console.log("::notice::no job of this run has finished, so there is nothing to record");
  process.exit();
}

/**
 * Spans of every job, its queue wait, steps and logged commands.
 * @hime5 ecosystems.ci-telemetry.job-spans
 */
const jobSpans = jobs.flatMap((job) => spansOfJob(job));

/**
 * Creation times of the jobs in order, whose earliest starts the run span.
 * @hime5 ecosystems.ci-telemetry.starts
 */
const starts = jobs.map((job) => stringField(job, "created_at")).toSorted();

/**
 * Completion times of the jobs in order, whose latest ends the run span.
 * @hime5 ecosystems.ci-telemetry.ends
 */
const ends = jobs.map((job) => stringField(job, "completed_at")).toSorted();

/**
 * Name of the workflow, used as the pipeline name and the root span name.
 * @hime5 ecosystems.ci-telemetry.workflow
 */
const workflow = stringField(first, "workflow_name");

/**
 * Overall outcome of the run, failure when any job failed.
 * @hime5 ecosystems.ci-telemetry.result
 */
const result = resultOfRun(jobSpans);

/**
 * Span covering the whole run from the first job created to the last completed.
 * @hime5 ecosystems.ci-telemetry.root-span
 */
const root: Span = {
  key: RUN,
  parent: undefined,
  name: workflow,
  start: nanosOf(starts.at(ID_START) ?? ""),
  end: nanosOf(ends.at(LAST) ?? ""),
  attributes: { "cicd.pipeline.result": result },
  failed: result === "failure",
};

/**
 * Trace that groups every span of the run attempt.
 * @hime5 ecosystems.ci-telemetry.trace-id
 */
const traceId = idOf("trace", TRACE_ID_LENGTH);

/**
 * OTLP resource attributes naming the pipeline, run, repository and commit.
 * @hime5 ecosystems.ci-telemetry.resource
 */
const resource = attributesOf({
  "service.name": "github-actions",
  "cicd.pipeline.name": workflow,
  "cicd.pipeline.run.id": runId,
  "cicd.pipeline.run.url.full": runUrl,
  "vcs.repository.url.full": `${server}/${repository}`,
  "vcs.ref.head.name": stringField(first, "head_branch"),
  "vcs.ref.head.revision": stringField(first, "head_sha"),
});

/**
 * Every span of the run encoded as OTLP JSON.
 * @hime5 ecosystems.ci-telemetry.spans
 */
const spans = [root, ...jobSpans].map((span) => exported(traceId, span));

/**
 * Instrumentation scope reported as the producer of the spans.
 * @hime5 ecosystems.ci-telemetry.scope
 */
const scope = { name: "masseater/ecosystems/ci-telemetry" };

/**
 * OTLP trace payload written to the telemetry folder for a later upload.
 * @hime5 ecosystems.ci-telemetry.trace
 */
const trace = {
  resourceSpans: [{ resource: { attributes: resource }, scopeSpans: [{ scope, spans }] }],
};

/**
 * Folder where the trace file is written for the upload step to pick up.
 * @hime5 ecosystems.ci-telemetry.directory
 */
const directory = env("CI_TELEMETRY_FILES");
mkdirSync(directory, { recursive: true });
writeFileSync(path.join(directory, "ci.jsonl"), `${JSON.stringify(trace)}\n`);
console.log(`recorded ${String(jobSpans.length)} spans of ${String(jobs.length)} jobs`);
