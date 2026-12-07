/**
 * Job step as the GitHub API reports it, with its conclusion and its start and end in nanoseconds.
 */
export interface Step {
  readonly name: string;
  readonly conclusion: string;
  readonly start: bigint;
  readonly end: bigint;
}

/** Telemetry span read from a job log, keyed to place it under its parent step, action or task. */
export interface Span {
  readonly key: string;
  readonly parent: string | undefined;
  readonly name: string;
  readonly start: bigint;
  readonly end: bigint;
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly failed: boolean;
}

/** Action or task whose start line was seen but whose end line has not come yet. */
interface Open {
  readonly key: string;
  readonly parent: string;
  readonly name: string;
  readonly start: bigint;
  readonly attributes: Readonly<Record<string, string | number>>;
}

/** Progress through a job log: the finished spans and the actions and tasks still open. */
interface State {
  readonly spans: readonly Span[];
  readonly actions: readonly Open[];
  readonly tasks: readonly Open[];
}

/** Timestamped job log line with the job, the span it belongs under and its position in the log. */
interface Line {
  readonly job: string;
  readonly time: bigint;
  readonly body: string;
  readonly parent: string;
  readonly sequence: string;
}

/** Lookup of a named capture group, giving an empty string for a group that did not match. */
type Groups = (name: string) => string;

/** Log line pattern with the change to the parsing state it causes. */
interface Transition {
  readonly pattern: RegExp;
  readonly apply: (state: State, line: Line, found: Groups) => State;
}

/**
 * Matches a job log line with its timestamp at 100-nanosecond precision and the text after it.
 * @hime5 ecosystems.ci-telemetry.log-spans.stamped-line
 */
const STAMPED =
  /^\uFEFF?(?<seconds>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.(?<ticks>\d{7})Z (?<body>.*)$/u;

/**
 * Matches the marker GitHub writes when a composite action step starts, with its display name and
 * id.
 * @hime5 ecosystems.ci-telemetry.log-spans.action-start
 */
const ACTION_START = /^##\[start-action display=(?<display>.*);id=(?<id>[^;\]]+)\]$/u;

/**
 * Matches the marker GitHub writes when a composite action step ends, with its id and conclusion.
 * @hime5 ecosystems.ci-telemetry.log-spans.action-end
 */
const ACTION_END =
  /^##\[end-action id=(?<id>[^;\]]+);outcome=[^;]+;conclusion=(?<conclusion>[^;]+);duration_ms=\d+\]$/u;

/**
 * Matches the line Vite+ prints when a task starts, with its command and cache status.
 * @hime5 ecosystems.ci-telemetry.log-spans.task-start
 */
const TASK_START =
  /^\[(?<name>[^\]]+)\] (?:~\S*)?\$ (?<command>.*) [◉○⊘] (?<cache>(?:remote )?cache (?:hit|miss|disabled))(?:: (?<reason>.*?))?(?:, (?:replaying|executing))?$/u;

/**
 * Matches the line Vite+ prints when a task's output ends.
 * @hime5 ecosystems.ci-telemetry.log-spans.task-end
 */
const TASK_END = /^── \[(?<name>[^\]]+)\] ──$/u;

/**
 * Nanoseconds in a millisecond, for converting the parsed second of a timestamp.
 * @hime5 ecosystems.ci-telemetry.log-spans.nanos-per-milli
 */
const NANOS_PER_MILLI = 1_000_000n;

/**
 * Nanoseconds in one of the seven fractional digits of a log timestamp.
 * @hime5 ecosystems.ci-telemetry.log-spans.nanos-per-tick
 */
const NANOS_PER_TICK = 100n;

/**
 * One second of tolerance, because the API's step start times are rounded and a step's first lines
 * can precede them.
 * @hime5 ecosystems.ci-telemetry.log-spans.step-start-slack
 */
const STEP_START_SLACK = 1_000_000_000n;

/**
 * Index a search returns when no step started before a line, which places the line under the job
 * itself.
 * @hime5 ecosystems.ci-telemetry.log-spans.not-found
 */
const NOT_FOUND = -1;

/**
 * Index of the innermost open action, which encloses the current line.
 * @hime5 ecosystems.ci-telemetry.log-spans.last
 */
const LAST = -1;

/**
 * Start index for keeping the open actions that came before one that ended.
 * @hime5 ecosystems.ci-telemetry.log-spans.first
 */
const FIRST = 0;

/**
 * Span attribute that carries the id of a composite action step, used to pair its start and end
 * markers.
 * @hime5 ecosystems.ci-telemetry.log-spans.action-id-attribute
 */
const ACTION_ID = "github.action.id";

/** Wraps the named groups of a regex match into a lookup that never fails. */
const groupsOf =
  (groups: Readonly<Record<string, string>> = {}): Groups =>
  (name) =>
    groups[name] ?? "";

/** Finds the key of the step running at a given time, or the job's key before any step starts. */
const stepKeyAt = (job: string, steps: readonly Step[], time: bigint): string => {
  const index = steps.findLastIndex((step) => step.start <= time + STEP_START_SLACK);
  if (index === NOT_FOUND) {
    return job;
  }
  return `${job}/step/${String(index)}`;
};

/** Decodes a URI-encoded action display name, keeping it as written when it is malformed. */
const decoded = (display: string): string => {
  try {
    return decodeURIComponent(display);
  } catch {
    return display;
  }
};

/** Finishes an open action or task into a span, failed when its conclusion is failure. */
const closed = (open: Open, end: bigint, conclusion: string): Span => ({
  key: open.key,
  parent: open.parent,
  name: open.name,
  start: open.start,
  end,
  attributes: open.attributes,
  failed: conclusion === "failure",
});

/** Opens a span for a composite action step whose start marker was read. */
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

/** Closes the open action whose end marker was read, recording its conclusion. */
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

/** Closes the open task of the given name, if one is open. */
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

/** Opens a span for a Vite+ task, closing an earlier run of the same task first. */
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

/**
 * Log line patterns tried in order, each with the change to the state it makes.
 * @hime5 ecosystems.ci-telemetry.log-spans.transitions
 */
const TRANSITIONS: readonly Transition[] = [
  { pattern: ACTION_START, apply: actionStarted },
  { pattern: ACTION_END, apply: actionEnded },
  { pattern: TASK_START, apply: taskStarted },
  {
    pattern: TASK_END,
    apply: (state, line, found) => taskClosed(state, found("name"), line.time),
  },
];

/** Picks the span a line belongs under: the innermost open action, or else the step. */
const parentOf = (state: State, step: string): string => {
  const enclosing = state.actions.at(LAST);
  if (enclosing === undefined) {
    return step;
  }
  return enclosing.key;
};

/** Converts a parsed log timestamp to nanoseconds since the epoch. */
const timeOf = (stamped: Groups): bigint =>
  BigInt(Date.parse(`${stamped("seconds")}Z`)) * NANOS_PER_MILLI +
  BigInt(stamped("ticks")) * NANOS_PER_TICK;

/**
 * Applies the first transition whose pattern matches a line, leaving the state as is when none
 * does.
 */
const applied = (state: State, line: Line): State => {
  for (const transition of TRANSITIONS) {
    const found = transition.pattern.exec(line.body);
    if (found !== null) {
      return transition.apply(state, line, groupsOf(found.groups));
    }
  }
  return state;
};

/** Advances the parsing state by one raw log line, skipping lines without a timestamp. */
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

/**
 * Reads a GitHub Actions job log into spans for its composite actions and Vite+ tasks, nested under
 * the job's steps.
 */
export const spansOfLog = (job: string, steps: readonly Step[], log: string): readonly Span[] => {
  const advance = afterLine(job, steps);
  let state: State = { spans: [], actions: [], tasks: [] };
  for (const text of log.split("\n")) {
    state = advance(state, text);
  }
  return state.spans;
};
