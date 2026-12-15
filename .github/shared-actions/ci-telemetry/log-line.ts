/** @hime5 ecosystems.ci-telemetry.groups */
export type Groups = (name: string) => string;

/** @hime5 ecosystems.ci-telemetry.stamped */
export interface Stamped {
  readonly time: bigint;
  readonly body: string;
}

/** @hime5 ecosystems.ci-telemetry.nanos-per-milli */
export const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 ecosystems.ci-telemetry.not-found */
export const NOT_FOUND = -1;

/** @hime5 ecosystems.ci-telemetry.first */
export const FIRST = 0;

/** @hime5 ecosystems.ci-telemetry.byte-order-mark */
const BYTE_ORDER_MARK = "\uFEFF";

/** @hime5 ecosystems.ci-telemetry.stamp-end */
const STAMP_END = " ";

/** @hime5 ecosystems.ci-telemetry.fraction-separator */
const FRACTION_SEPARATOR = ".";

/** @hime5 ecosystems.ci-telemetry.utc */
const UTC = "Z";

/** @hime5 ecosystems.ci-telemetry.tick-digits */
const TICK_DIGITS = 7;

/** @hime5 ecosystems.ci-telemetry.nanos-per-tick */
const NANOS_PER_TICK = 100n;

/** @hime5 ecosystems.ci-telemetry.action-start */
export const ACTION_START = "##[start-action ";

/** @hime5 ecosystems.ci-telemetry.action-end */
export const ACTION_END = "##[end-action ";

/** @hime5 ecosystems.ci-telemetry.command-close */
const COMMAND_CLOSE = "]";

/** @hime5 ecosystems.ci-telemetry.field-separator */
const FIELD_SEPARATOR = ";";

/** @hime5 ecosystems.ci-telemetry.value-separator */
const VALUE_SEPARATOR = "=";

/** @hime5 ecosystems.ci-telemetry.task-name-open */
const TASK_NAME_OPEN = "[";

/** @hime5 ecosystems.ci-telemetry.task-name-close */
const TASK_NAME_CLOSE = "] ";

/** @hime5 ecosystems.ci-telemetry.task-directory */
const TASK_DIRECTORY = "~";

/** @hime5 ecosystems.ci-telemetry.task-prompt */
const TASK_PROMPT = "$ ";

/** @hime5 ecosystems.ci-telemetry.task-markers */
const TASK_MARKERS: readonly string[] = [" ◉ ", " ○ ", " ⊘ "];

/** @hime5 ecosystems.ci-telemetry.task-cache-statuses */
const TASK_CACHE_STATUSES: ReadonlySet<string> = new Set([
  "cache hit",
  "cache miss",
  "cache disabled",
  "remote cache hit",
  "remote cache miss",
  "remote cache disabled",
]);

/** @hime5 ecosystems.ci-telemetry.task-reason-separator */
const TASK_REASON_SEPARATOR = ": ";

/** @hime5 ecosystems.ci-telemetry.task-progress */
const TASK_PROGRESS: readonly string[] = [", replaying", ", executing"];

/** @hime5 ecosystems.ci-telemetry.task-end-open */
const TASK_END_OPEN = "── [";

/** @hime5 ecosystems.ci-telemetry.task-end-close */
const TASK_END_CLOSE = "] ──";

const groupsOf =
  (groups: Readonly<Record<string, string>> = {}): Groups =>
  (name) =>
    groups[name] ?? "";

/** @hime5 ecosystems.ci-telemetry.split */
interface Split {
  readonly before: string;
  readonly after: string;
}

const splitAt = (text: string, at: number, separator: string): Split => ({
  before: text.slice(FIRST, at),
  after: text.slice(at + separator.length),
});

const splitAtFirst = (text: string, separator: string): Split | undefined => {
  const at = text.indexOf(separator);
  if (at === NOT_FOUND) {
    return undefined;
  }
  return splitAt(text, at, separator);
};

const splitAtLast = (text: string, separators: readonly string[]): Split | undefined => {
  const [last] = separators
    .map((separator) => ({ separator, at: text.lastIndexOf(separator) }))
    .filter(({ at }) => at !== NOT_FOUND)
    .toSorted((left, right) => right.at - left.at);
  if (last === undefined) {
    return undefined;
  }
  return splitAt(text, last.at, last.separator);
};

const inside = (body: string, open: string, close: string): string | undefined => {
  if (!body.startsWith(open) || !body.endsWith(close) || body.length < open.length + close.length) {
    return undefined;
  }
  return body.slice(open.length, body.length - close.length);
};

const fieldsOf = (text: string): Groups =>
  groupsOf(
    Object.fromEntries(
      text.split(FIELD_SEPARATOR).map((pair) => {
        const { before, after } = splitAtFirst(pair, VALUE_SEPARATOR) ?? {
          before: pair,
          after: "",
        };
        return [before, after];
      }),
    ),
  );

export const commandOf =
  (open: string) =>
  (body: string): Groups | undefined => {
    const fields = inside(body, open, COMMAND_CLOSE);
    if (fields === undefined) {
      return undefined;
    }
    return fieldsOf(fields);
  };

const withoutProgress = (status: string): string => {
  const progress = TASK_PROGRESS.find((suffix) => status.endsWith(suffix));
  if (progress === undefined) {
    return status;
  }
  return status.slice(FIRST, status.length - progress.length);
};

const namedOf = (body: string): Split | undefined => {
  if (!body.startsWith(TASK_NAME_OPEN)) {
    return undefined;
  }
  return splitAtFirst(body.slice(TASK_NAME_OPEN.length), TASK_NAME_CLOSE);
};

const commandLineOf = (rest: string): string | undefined => {
  const prompted = splitAtFirst(rest, TASK_PROMPT);
  if (prompted === undefined) {
    return undefined;
  }
  if (prompted.before !== "" && !prompted.before.startsWith(TASK_DIRECTORY)) {
    return undefined;
  }
  return prompted.after;
};

const cacheOf = (status: string): Split | undefined => {
  const settled = withoutProgress(status);
  const cache = splitAtFirst(settled, TASK_REASON_SEPARATOR) ?? { before: settled, after: "" };
  if (!TASK_CACHE_STATUSES.has(cache.before)) {
    return undefined;
  }
  return cache;
};

export const taskStartOf = (body: string): Groups | undefined => {
  const named = namedOf(body);
  if (named === undefined) {
    return undefined;
  }
  const marked = splitAtLast(commandLineOf(named.after) ?? "", TASK_MARKERS);
  if (marked === undefined) {
    return undefined;
  }
  const cache = cacheOf(marked.after);
  if (cache === undefined) {
    return undefined;
  }
  return groupsOf({
    name: named.before,
    command: marked.before,
    cache: cache.before,
    reason: cache.after,
  });
};

export const taskEndOf = (body: string): Groups | undefined => {
  const name = inside(body, TASK_END_OPEN, TASK_END_CLOSE);
  if (name === undefined) {
    return undefined;
  }
  return groupsOf({ name });
};

const isDigit = (character: string): boolean => character >= "0" && character <= "9";

const instantOf = (stamp: string): bigint | undefined => {
  const parts = splitAtFirst(stamp, FRACTION_SEPARATOR);
  if (parts === undefined || !parts.after.endsWith(UTC)) {
    return undefined;
  }
  const milliseconds = Date.parse(`${parts.before}${UTC}`);
  const ticks = parts.after.slice(FIRST, parts.after.length - UTC.length);
  if (
    Number.isNaN(milliseconds) ||
    ticks.length !== TICK_DIGITS ||
    !ticks.split("").every((character) => isDigit(character))
  ) {
    return undefined;
  }
  return BigInt(milliseconds) * NANOS_PER_MILLI + BigInt(ticks) * NANOS_PER_TICK;
};

const unmarked = (text: string): string => {
  if (text.startsWith(BYTE_ORDER_MARK)) {
    return text.slice(BYTE_ORDER_MARK.length);
  }
  return text;
};

export const stampedOf = (text: string): Stamped | undefined => {
  const stamped = splitAtFirst(unmarked(text), STAMP_END);
  if (stamped === undefined) {
    return undefined;
  }
  const time = instantOf(stamped.before);
  if (time === undefined) {
    return undefined;
  }
  return { time, body: stamped.after };
};
