import { Array as Arr, Option, pipe } from "effect";

/**
 * Whether a shell variable is known safe on every path, possibly attacker-controlled, or never set,
 * keyed by themselves so code names a status rather than spelling it.
 * @hime5 fu4.shell-flow-scope.status-by-name
 */
export const STATUS = { clean: "clean", dirty: "dirty", empty: "empty" } as const;

/** Safety of one shell variable at one point of a script. */
export type Status = (typeof STATUS)[keyof typeof STATUS];

/**
 * Starting point when combining statuses, which leaves the first real status unchanged.
 * @hime5 fu4.shell-flow-scope.empty-status
 */
const EMPTY_STATUS = STATUS.empty;

/** Status of every shell variable at one point of a script. */
export interface Scope {
  readonly statuses: ReadonlyMap<string, Status>;
}

/**
 * Shell special and builtin variables whose values cannot carry injected text.
 * @hime5 fu4.shell-flow-scope.clean-variables
 */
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

/**
 * Variable states where nothing is known, used when a path cannot be reached.
 * @hime5 fu4.shell-flow-scope.empty-scope
 */
export const EMPTY_SCOPE: Scope = { statuses: new Map() };

/** Variable states at the start of a script, with only builtin safe variables known clean. */
export const initialScope = (): Scope => ({
  statuses: new Map(
    pipe(
      CLEAN_VARIABLES,
      Arr.map((name): readonly [string, Status] => [name, STATUS.clean]),
    ),
  ),
});

/** Combines a variable's statuses from two branches, clean only when both agree. */
const joinStatus = (left: Status, right: Status): Status => {
  if (left === "empty") {
    return right;
  }
  if (right === "empty" || left === right) {
    return left;
  }
  return STATUS.dirty;
};

/** Combines the statuses of parts concatenated into one value, clean only when every part is. */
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

/** Reduces many statuses with a combining rule, starting from the neutral status. */
const foldStatuses =
  (combine: (left: Status, right: Status) => Status) =>
  (statuses: readonly Status[]): Status =>
    Arr.reduce(statuses, EMPTY_STATUS, combine);

/** Status of a variable reached along several branches. */
export const mergeAll = foldStatuses(joinStatus);

/** Status of a value built by concatenating several parts. */
export const appendAll = foldStatuses(append);

/** Status of a variable in a scope, treating unknown variables as dirty. */
export const statusOf =
  (name: string) =>
  (scope: Scope): Status =>
    scope.statuses.get(name) ?? STATUS.dirty;

/** Scope entry recording that a variable was declared as an integer. */
export const integerKey = (name: string): string => `%${name}`;

/** Scope entry recording that a shell function was defined on every path. */
export const functionKey = (name: string): string => `()${name}`;

/** Tells whether a variable is known to hold an integer and so cannot inject text. */
export const isInteger =
  (name: string) =>
  (scope: Scope): boolean =>
    statusOf(integerKey(name))(scope) === "clean";

/** Status of a variable's value, clean when it is declared an integer. */
export const valueOf =
  (name: string) =>
  (scope: Scope): Status => {
    if (isInteger(name)(scope)) {
      return STATUS.clean;
    }
    return statusOf(name)(scope);
  };

/** Merges the variable states of two branches. */
const joinScopes = (left: Scope, right: Scope): Scope => {
  const statuses = new Map<string, Status>();
  for (const name of new Set([...left.statuses.keys(), ...right.statuses.keys()])) {
    statuses.set(name, joinStatus(statusOf(name)(left), statusOf(name)(right)));
  }
  return { statuses };
};

/** Merges two possibly unreachable states, keeping the reachable one when only one is. */
const join = (left: Option.Option<Scope>, right: Option.Option<Scope>): Option.Option<Scope> => {
  if (Option.isNone(left)) {
    return right;
  }
  if (Option.isNone(right)) {
    return left;
  }
  return Option.some(joinScopes(left.value, right.value));
};

/** Merges the variable states reached along many paths. */
export const joinAll = (flows: readonly Option.Option<Scope>[]): Option.Option<Scope> => {
  let joined = Option.none<Scope>();
  for (const flow of flows) {
    joined = join(joined, flow);
  }
  return joined;
};

/** New status given to one variable by a write. */
export interface Change {
  readonly name: string;
  readonly status: Status;
}

/** Scope with one variable's status replaced. */
const withStatus =
  ({ name, status }: Change) =>
  (scope: Scope): Scope => ({
    statuses: new Map([...scope.statuses, [name, status]]),
  });

/** Applies one variable write to a reachable state. */
export const setStatus =
  (change: Change) =>
  (flow: Option.Option<Scope>): Option.Option<Scope> =>
    pipe(flow, Option.map(withStatus(change)));

/** Applies variable writes in order. */
export const setAll =
  (changes: readonly Change[]) =>
  (flow: Option.Option<Scope>): Option.Option<Scope> => {
    let current = flow;
    for (const change of changes) {
      current = setStatus(change)(current);
    }
    return current;
  };

/** Variable states of a path, empty when the path is unreachable. */
export const scopeOf = (flow: Option.Option<Scope>): Scope =>
  Option.getOrElse(flow, () => EMPTY_SCOPE);
