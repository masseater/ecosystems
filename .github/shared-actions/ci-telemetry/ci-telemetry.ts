import { hash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { env, field, run, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.ci-telemetry.step */
export interface Step {
  readonly name: string;
  readonly conclusion: string;
  readonly start: bigint;
  readonly end: bigint;
}

/** @hime5 ecosystems.ci-telemetry.span */
export interface Span {
  readonly key: string;
  readonly parent: string | undefined;
  readonly name: string;
  readonly start: bigint;
  readonly end: bigint;
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly failed: boolean;
}

/** @hime5 ecosystems.ci-telemetry.open */
interface Open {
  readonly key: string;
  readonly parent: string;
  readonly name: string;
  readonly start: bigint;
  readonly attributes: Readonly<Record<string, string | number>>;
}

/** @hime5 ecosystems.ci-telemetry.state */
interface State {
  readonly spans: readonly Span[];
  readonly actions: readonly Open[];
  readonly tasks: readonly Open[];
}

/** @hime5 ecosystems.ci-telemetry.line */
interface Line {
  readonly job: string;
  readonly time: bigint;
  readonly body: string;
  readonly parent: string;
  readonly sequence: string;
}

/** @hime5 ecosystems.ci-telemetry.groups */
type Groups = (name: string) => string;

/** @hime5 ecosystems.ci-telemetry.transition */
interface Transition {
  readonly pattern: RegExp;
  readonly apply: (state: State, line: Line, found: Groups) => State;
}

/** @hime5 ecosystems.ci-telemetry.stamped-line */
const STAMPED =
  /^\uFEFF?(?<seconds>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.(?<ticks>\d{7})Z (?<body>.*)$/u;

/** @hime5 ecosystems.ci-telemetry.action-start */
const ACTION_START = /^##\[start-action display=(?<display>.*);id=(?<id>[^;\]]+)\]$/u;

/** @hime5 ecosystems.ci-telemetry.action-end */
const ACTION_END =
  /^##\[end-action id=(?<id>[^;\]]+);outcome=[^;]+;conclusion=(?<conclusion>[^;]+);duration_ms=\d+\]$/u;

/** @hime5 ecosystems.ci-telemetry.task-start */
const TASK_START =
  /^\[(?<name>[^\]]+)\] (?:~\S*)?\$ (?<command>.*) [◉○⊘] (?<cache>(?:remote )?cache (?:hit|miss|disabled))(?:: (?<reason>.*?))?(?:, (?:replaying|executing))?$/u;

/** @hime5 ecosystems.ci-telemetry.task-end */
const TASK_END = /^── \[(?<name>[^\]]+)\] ──$/u;

/** @hime5 ecosystems.ci-telemetry.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 ecosystems.ci-telemetry.nanos-per-tick */
const NANOS_PER_TICK = 100n;

/** @hime5 ecosystems.ci-telemetry.step-start-slack */
const STEP_START_SLACK = 1_000_000_000n;

/** @hime5 ecosystems.ci-telemetry.not-found */
const NOT_FOUND = -1;

/** @hime5 ecosystems.ci-telemetry.last */
const LAST = -1;

/** @hime5 ecosystems.ci-telemetry.first */
const FIRST = 0;

/** @hime5 ecosystems.ci-telemetry.action-id-attribute */
const ACTION_ID = "github.action.id";

const groupsOf =
  (groups: Readonly<Record<string, string>> = {}): Groups =>
  (name) =>
    groups[name] ?? "";

const stepKeyAt = (job: string, steps: readonly Step[], time: bigint): string => {
  const index = steps.findLastIndex((step) => step.start <= time + STEP_START_SLACK);
  if (index === NOT_FOUND) {
    return job;
  }
  return `${job}/step/${String(index)}`;
};

const decoded = (display: string): string => {
  try {
    return decodeURIComponent(display);
  } catch {
    return display;
  }
};

const closed = (open: Open, end: bigint, conclusion: string): Span => ({
  key: open.key,
  parent: open.parent,
  name: open.name,
  start: open.start,
  end,
  attributes: open.attributes,
  failed: conclusion === "failure",
});

const actionStarted = (state: State, line: Line, found: Groups): State => {
  const id = found("id");
  const action: Open = {
    key: `${line.job}/action/${line.sequence}/${id}`,
    parent: line.parent,
    name: decoded(found("display")),
    start: line.time,
    attributes: { [ACTION_ID]: id },
  };
  return { ...state, actions: [...state.actions, action] };
};

const actionEnded = (state: State, line: Line, found: Groups): State => {
  const id = found("id");
  const index = state.actions.findLastIndex((action) => action.attributes[ACTION_ID] === id);
  const action = state.actions[index];
  if (action === undefined) {
    return state;
  }
  const conclusion = found("conclusion");
  const attributes = { ...action.attributes, "github.action.conclusion": conclusion };
  return {
    ...state,
    spans: [...state.spans, closed({ ...action, attributes }, line.time, conclusion)],
    actions: state.actions.slice(FIRST, index),
  };
};

const taskClosed = (state: State, name: string, time: bigint): State => {
  const task = state.tasks.find((open) => open.name === name);
  if (task === undefined) {
    return state;
  }
  return {
    ...state,
    spans: [...state.spans, closed(task, time, "")],
    tasks: state.tasks.filter((open) => open !== task),
  };
};

const taskStarted = (state: State, line: Line, found: Groups): State => {
  const name = found("name");
  const task: Open = {
    key: `${line.job}/task/${line.sequence}/${name}`,
    parent: line.parent,
    name,
    start: line.time,
    attributes: {
      "vp.task.command": found("command"),
      "vp.task.cache": found("cache"),
      "vp.task.cache.reason": found("reason"),
    },
  };
  const before = taskClosed(state, name, line.time);
  return { ...before, tasks: [...before.tasks, task] };
};

/** @hime5 ecosystems.ci-telemetry.transitions */
const TRANSITIONS: readonly Transition[] = [
  { pattern: ACTION_START, apply: actionStarted },
  { pattern: ACTION_END, apply: actionEnded },
  { pattern: TASK_START, apply: taskStarted },
  {
    pattern: TASK_END,
    apply: (state, line, found) => taskClosed(state, found("name"), line.time),
  },
];

const parentOf = (state: State, step: string): string => {
  const enclosing = state.actions.at(LAST);
  if (enclosing === undefined) {
    return step;
  }
  return enclosing.key;
};

const timeOf = (stamped: Groups): bigint =>
  BigInt(Date.parse(`${stamped("seconds")}Z`)) * NANOS_PER_MILLI +
  BigInt(stamped("ticks")) * NANOS_PER_TICK;

const applied = (state: State, line: Line): State => {
  for (const transition of TRANSITIONS) {
    const found = transition.pattern.exec(line.body);
    if (found !== null) {
      return transition.apply(state, line, groupsOf(found.groups));
    }
  }
  return state;
};

const afterLine =
  (job: string, steps: readonly Step[]) =>
  (state: State, text: string): State => {
    const match = STAMPED.exec(text);
    if (match === null) {
      return state;
    }
    const stamped = groupsOf(match.groups);
    const time = timeOf(stamped);
    return applied(state, {
      job,
      time,
      body: stamped("body"),
      parent: parentOf(state, stepKeyAt(job, steps, time)),
      sequence: String(state.spans.length + state.actions.length + state.tasks.length),
    });
  };

export const spansOfLog = (job: string, steps: readonly Step[], log: string): readonly Span[] => {
  const advance = afterLine(job, steps);
  let state: State = { spans: [], actions: [], tasks: [] };
  for (const text of log.split("\n")) {
    state = advance(state, text);
  }
  return state.spans;
};

/** @hime5 ecosystems.ci-telemetry.jobs-filter */
const JOBS_FILTER = `.jobs[] | select(.completed_at != null) | {id: (.id | tostring), name, conclusion,
  created_at, started_at, completed_at, runner_name: (.runner_name // ""), workflow_name, head_sha,
  head_branch: (.head_branch // ""),
  steps: [.steps[]? | select(.started_at != null and .completed_at != null)
    | {name, conclusion, started_at, completed_at}]}`;

/** @hime5 ecosystems.ci-telemetry.trace-id-length */
const TRACE_ID_LENGTH = 32;

/** @hime5 ecosystems.ci-telemetry.span-id-length */
const SPAN_ID_LENGTH = 16;

/** @hime5 ecosystems.ci-telemetry.id-start */
const ID_START = 0;

/** @hime5 ecosystems.ci-telemetry.status-error */
const STATUS_ERROR = 2;

/** @hime5 ecosystems.ci-telemetry.status-unset */
const STATUS_UNSET = 0;

/** @hime5 ecosystems.ci-telemetry.kind-internal */
const KIND_INTERNAL = 1;

/** @hime5 ecosystems.ci-telemetry.run-key */
const RUN = "run";

/** @hime5 ecosystems.ci-telemetry.results */
const RESULTS: Readonly<Record<string, string>> = {
  cancelled: "cancellation",
  timed_out: "timeout",
};

/** @hime5 ecosystems.ci-telemetry.run-context */
interface RunContext {
  readonly repository: string;
  readonly runId: string;
  readonly token: string;
  readonly server: string;
  readonly runUrl: string;
}

const idOf = ({ runUrl }: RunContext, key: string, length: number): string =>
  hash("sha256", `${runUrl}/${key}`).slice(ID_START, length);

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

const logOf = ({ repository, token }: RunContext, job: unknown): string => {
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

const spansOfJob = (context: RunContext, job: unknown): readonly Span[] => {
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
      "cicd.pipeline.task.run.url.full": `${context.runUrl}/job/${id}`,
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
  return [queued, jobSpan, ...stepSpans, ...spansOfLog(jobSpan.key, steps, logOf(context, job))];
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

const exported = (context: RunContext, traceId: string, span: Span): unknown => {
  const body = {
    traceId,
    spanId: idOf(context, span.key, SPAN_ID_LENGTH),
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
  return { ...body, parentSpanId: idOf(context, span.parent, SPAN_ID_LENGTH) };
};

if (import.meta.main) {
  const repository = env("GITHUB_REPOSITORY");
  const runId = env("GITHUB_RUN_ID");
  const attempt = env("GITHUB_RUN_ATTEMPT");
  const token = env("GH_TOKEN");
  const server = env("GITHUB_SERVER_URL");
  const runUrl = `${server}/${repository}/actions/runs/${runId}/attempts/${attempt}`;
  const context: RunContext = { repository, runId, token, server, runUrl };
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

  const jobSpans = jobs.flatMap((job) => spansOfJob(context, job));

  const starts = jobs.map((job) => stringField(job, "created_at")).toSorted();

  const ends = jobs.map((job) => stringField(job, "completed_at")).toSorted();

  const workflow = stringField(first, "workflow_name");

  const result = resultOfRun(jobSpans);

  const root: Span = {
    key: RUN,
    parent: undefined,
    name: workflow,
    start: nanosOf(starts.at(ID_START) ?? ""),
    end: nanosOf(ends.at(LAST) ?? ""),
    attributes: { "cicd.pipeline.result": result },
    failed: result === "failure",
  };

  const traceId = idOf(context, "trace", TRACE_ID_LENGTH);

  const resource = attributesOf({
    "service.name": "github-actions",
    "cicd.pipeline.name": workflow,
    "cicd.pipeline.run.id": runId,
    "cicd.pipeline.run.url.full": runUrl,
    "vcs.repository.url.full": `${server}/${repository}`,
    "vcs.ref.head.name": stringField(first, "head_branch"),
    "vcs.ref.head.revision": stringField(first, "head_sha"),
  });

  const spans = [root, ...jobSpans].map((span) => exported(context, traceId, span));

  const scope = { name: "masseater/ecosystems/ci-telemetry" };

  const trace = {
    resourceSpans: [{ resource: { attributes: resource }, scopeSpans: [{ scope, spans }] }],
  };

  const directory = env("CI_TELEMETRY_FILES");
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, "ci.jsonl"), `${JSON.stringify(trace)}\n`);
  console.log(`recorded ${String(jobSpans.length)} spans of ${String(jobs.length)} jobs`);
}
