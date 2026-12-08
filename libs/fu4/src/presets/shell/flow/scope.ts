import { Array as Arr, Option, pipe } from "effect";

/** @hime5 fu4.shell-flow-scope.status-by-name Whether a shell variable is known safe on every path, possibly attacker-controlled, or never set, keyed by themselves so code names a status rather than spelling it. */
export const STATUS = { clean: "clean", dirty: "dirty", empty: "empty" } as const;

export type Status = (typeof STATUS)[keyof typeof STATUS];

/** @hime5 fu4.shell-flow-scope.empty-status Starting point when combining statuses, which leaves the first real status unchanged. */
const EMPTY_STATUS = STATUS.empty;

export interface Scope {
  readonly statuses: ReadonlyMap<string, Status>;
}

/** @hime5 fu4.shell-flow-scope.clean-variables Shell special and builtin variables whose values cannot carry injected text. */
const CLEAN_VARIABLES: readonly string[] = [
  "-",
  "$",
  "?",
  "!",
  "#",
  "BASHPID",
  "BASH_ARGC",
  "BASH_LINENO",
  "BASH_SUBSHELL",
  "EUID",
  "EPOCHREALTIME",
  "EPOCHSECONDS",
  "LINENO",
  "OPTIND",
  "PPID",
  "RANDOM",
  "READLINE_ARGUMENT",
  "READLINE_MARK",
  "READLINE_POINT",
  "SECONDS",
  "SHELLOPTS",
  "SHLVL",
  "SRANDOM",
  "UID",
  "COLUMNS",
  "HISTFILESIZE",
  "HISTSIZE",
  "LINES",
  "FLAGS_ERROR",
  "FLAGS_FALSE",
  "FLAGS_TRUE",
];

/** @hime5 fu4.shell-flow-scope.empty-scope Variable states where nothing is known, used when a path cannot be reached. */
export const EMPTY_SCOPE: Scope = { statuses: new Map() };

export const initialScope = (): Scope => ({
  statuses: new Map(
    pipe(
      CLEAN_VARIABLES,
      Arr.map((name): readonly [string, Status] => [name, STATUS.clean]),
    ),
  ),
});

const joinStatus = (left: Status, right: Status): Status => {
  if (left === "empty") {
    return right;
  }
  if (right === "empty" || left === right) {
    return left;
  }
  return STATUS.dirty;
};

const append = (left: Status, right: Status): Status => {
  if (left === "empty") {
    return right;
  }
  if (right === "empty") {
    return left;
  }
  if (left === "clean" && right === "clean") {
    return STATUS.clean;
  }
  return STATUS.dirty;
};

const foldStatuses =
  (combine: (left: Status, right: Status) => Status) =>
  (statuses: readonly Status[]): Status =>
    Arr.reduce(statuses, EMPTY_STATUS, combine);

export const mergeAll = foldStatuses(joinStatus);

export const appendAll = foldStatuses(append);

export const statusOf =
  (name: string) =>
  (scope: Scope): Status =>
    scope.statuses.get(name) ?? STATUS.dirty;

export const integerKey = (name: string): string => `%${name}`;

export const functionKey = (name: string): string => `()${name}`;

export const isInteger =
  (name: string) =>
  (scope: Scope): boolean =>
    statusOf(integerKey(name))(scope) === "clean";

export const valueOf =
  (name: string) =>
  (scope: Scope): Status => {
    if (isInteger(name)(scope)) {
      return STATUS.clean;
    }
    return statusOf(name)(scope);
  };

const joinScopes = (left: Scope, right: Scope): Scope => {
  const statuses = new Map<string, Status>();
  for (const name of new Set([...left.statuses.keys(), ...right.statuses.keys()])) {
    statuses.set(name, joinStatus(statusOf(name)(left), statusOf(name)(right)));
  }
  return { statuses };
};

const join = (left: Option.Option<Scope>, right: Option.Option<Scope>): Option.Option<Scope> => {
  if (Option.isNone(left)) {
    return right;
  }
  if (Option.isNone(right)) {
    return left;
  }
  return Option.some(joinScopes(left.value, right.value));
};

export const joinAll = (flows: readonly Option.Option<Scope>[]): Option.Option<Scope> => {
  let joined = Option.none<Scope>();
  for (const flow of flows) {
    joined = join(joined, flow);
  }
  return joined;
};

export interface Change {
  readonly name: string;
  readonly status: Status;
}

const withStatus =
  ({ name, status }: Change) =>
  (scope: Scope): Scope => ({
    statuses: new Map([...scope.statuses, [name, status]]),
  });

export const setStatus =
  (change: Change) =>
  (flow: Option.Option<Scope>): Option.Option<Scope> =>
    pipe(flow, Option.map(withStatus(change)));

export const setAll =
  (changes: readonly Change[]) =>
  (flow: Option.Option<Scope>): Option.Option<Scope> => {
    let current = flow;
    for (const change of changes) {
      current = setStatus(change)(current);
    }
    return current;
  };

export const scopeOf = (flow: Option.Option<Scope>): Scope =>
  Option.getOrElse(flow, () => EMPTY_SCOPE);
