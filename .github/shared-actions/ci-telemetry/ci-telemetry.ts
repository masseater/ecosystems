import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { env, field, run, stringField } from "../shared/runner.ts";
import type { Span, Step } from "./log-spans.ts";
import { spansOfLog } from "./log-spans.ts";

/** @hime5 ecosystems.ci-telemetry.jobs-filter jq program that keeps finished jobs of the run and only the job and step fields the trace needs, one JSON object per line. */
const JOBS_FILTER = `.jobs[] | select(.completed_at != null) | {id: (.id | tostring), name, conclusion,
  created_at, started_at, completed_at, runner_name: (.runner_name // ""), workflow_name, head_sha,
  head_branch: (.head_branch // ""),
  steps: [.steps[]? | select(.started_at != null and .completed_at != null)
    | {name, conclusion, started_at, completed_at}]}`;

/** @hime5 ecosystems.ci-telemetry.trace-id-length Hex length of an OTLP trace id, 16 bytes. */
const TRACE_ID_LENGTH = 32;

/** @hime5 ecosystems.ci-telemetry.span-id-length Hex length of an OTLP span id, 8 bytes. */
const SPAN_ID_LENGTH = 16;

/** @hime5 ecosystems.ci-telemetry.id-start Index where hashed ids are cut from and where the earliest job start is read. */
const ID_START = 0;

/** @hime5 ecosystems.ci-telemetry.nanos-per-milli Factor turning epoch milliseconds from GitHub timestamps into OTLP nanoseconds. */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 ecosystems.ci-telemetry.status-error OTLP status code marking a failed span. */
const STATUS_ERROR = 2;

/** @hime5 ecosystems.ci-telemetry.status-unset OTLP status code left on spans that did not fail. */
const STATUS_UNSET = 0;

/** @hime5 ecosystems.ci-telemetry.kind-internal OTLP span kind given to every run, job and step span. */
const KIND_INTERNAL = 1;

/** @hime5 ecosystems.ci-telemetry.last Index reading the latest job completion time as the end of the run. */
const LAST = -1;

/** @hime5 ecosystems.ci-telemetry.run-key Key of the root span of the workflow run, which job spans name as their parent. */
const RUN = "run";

/** @hime5 ecosystems.ci-telemetry.results Maps GitHub conclusions to the semantic-convention task result names where the two differ. */
const RESULTS: Readonly<Record<string, string>> = {
  cancelled: "cancellation",
  timed_out: "timeout",
};

/** @hime5 ecosystems.ci-telemetry.repository Owner and name of the repository whose run is recorded. */
const repository = env("GITHUB_REPOSITORY");

/** @hime5 ecosystems.ci-telemetry.run-id Workflow run whose jobs become spans. */
const runId = env("GITHUB_RUN_ID");

/** @hime5 ecosystems.ci-telemetry.attempt Attempt of the run being recorded, since a rerun has its own jobs. */
const attempt = env("GITHUB_RUN_ATTEMPT");

/** @hime5 ecosystems.ci-telemetry.token GitHub token used to read jobs and logs through gh. */
const token = env("GH_TOKEN");

/** @hime5 ecosystems.ci-telemetry.server GitHub web origin used to build run and repository URLs. */
const server = env("GITHUB_SERVER_URL");

/** @hime5 ecosystems.ci-telemetry.run-url Web address of the run attempt, recorded on spans and hashed into ids so they are stable per attempt. */
const runUrl = `${server}/${repository}/actions/runs/${runId}/attempts/${attempt}`;

const idOf = (key: string, length: number): string =>
  createHash("sha256").update(`${runUrl}/${key}`).digest("hex").slice(ID_START, length);

const nanosOf = (time: string): bigint => BigInt(Date.parse(time)) * NANOS_PER_MILLI;

const resultOf = (conclusion: string): string => RESULTS[conclusion] ?? conclusion;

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

const resultOfRun = (spans: readonly Span[]): string => {
  if (spans.some((span) => span.parent === RUN && span.failed)) {
    return "failure";
  }
  return "success";
};

const valueOf = (value: string | number): unknown => {
  if (typeof value === "number") {
    return { intValue: String(value) };
  }
  return { stringValue: value };
};

const attributesOf = (attributes: Readonly<Record<string, string | number>>): readonly unknown[] =>
  Object.entries(attributes).map(([key, value]) => ({ key, value: valueOf(value) }));

const statusOf = (span: Span): number => {
  if (span.failed) {
    return STATUS_ERROR;
  }
  return STATUS_UNSET;
};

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

/** @hime5 ecosystems.ci-telemetry.jobs Finished jobs of the run attempt, read page by page from the GitHub API. */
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

const [first] = jobs;
if (first === undefined) {
  console.log("::notice::no job of this run has finished, so there is nothing to record");
  process.exit();
}

/** @hime5 ecosystems.ci-telemetry.job-spans Spans of every job, its queue wait, steps and logged commands. */
const jobSpans = jobs.flatMap((job) => spansOfJob(job));

/** @hime5 ecosystems.ci-telemetry.starts Creation times of the jobs in order, whose earliest starts the run span. */
const starts = jobs.map((job) => stringField(job, "created_at")).toSorted();

/** @hime5 ecosystems.ci-telemetry.ends Completion times of the jobs in order, whose latest ends the run span. */
const ends = jobs.map((job) => stringField(job, "completed_at")).toSorted();

/** @hime5 ecosystems.ci-telemetry.workflow Name of the workflow, used as the pipeline name and the root span name. */
const workflow = stringField(first, "workflow_name");

/** @hime5 ecosystems.ci-telemetry.result Overall outcome of the run, failure when any job failed. */
const result = resultOfRun(jobSpans);

/** @hime5 ecosystems.ci-telemetry.root-span Span covering the whole run from the first job created to the last completed. */
const root: Span = {
  key: RUN,
  parent: undefined,
  name: workflow,
  start: nanosOf(starts.at(ID_START) ?? ""),
  end: nanosOf(ends.at(LAST) ?? ""),
  attributes: { "cicd.pipeline.result": result },
  failed: result === "failure",
};

/** @hime5 ecosystems.ci-telemetry.trace-id Trace that groups every span of the run attempt. */
const traceId = idOf("trace", TRACE_ID_LENGTH);

/** @hime5 ecosystems.ci-telemetry.resource OTLP resource attributes naming the pipeline, run, repository and commit. */
const resource = attributesOf({
  "service.name": "github-actions",
  "cicd.pipeline.name": workflow,
  "cicd.pipeline.run.id": runId,
  "cicd.pipeline.run.url.full": runUrl,
  "vcs.repository.url.full": `${server}/${repository}`,
  "vcs.ref.head.name": stringField(first, "head_branch"),
  "vcs.ref.head.revision": stringField(first, "head_sha"),
});

/** @hime5 ecosystems.ci-telemetry.spans Every span of the run encoded as OTLP JSON. */
const spans = [root, ...jobSpans].map((span) => exported(traceId, span));

/** @hime5 ecosystems.ci-telemetry.scope Instrumentation scope reported as the producer of the spans. */
const scope = { name: "masseater/ecosystems/ci-telemetry" };

/** @hime5 ecosystems.ci-telemetry.trace OTLP trace payload written to the telemetry folder for a later upload. */
const trace = {
  resourceSpans: [{ resource: { attributes: resource }, scopeSpans: [{ scope, spans }] }],
};

/** @hime5 ecosystems.ci-telemetry.directory Folder where the trace file is written for the upload step to pick up. */
const directory = env("CI_TELEMETRY_FILES");
mkdirSync(directory, { recursive: true });
writeFileSync(path.join(directory, "ci.jsonl"), `${JSON.stringify(trace)}\n`);
console.log(`recorded ${String(jobSpans.length)} spans of ${String(jobs.length)} jobs`);
