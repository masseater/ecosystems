import {
  Array as Arr,
  Config,
  Effect,
  Exit,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { spoolWritten } from "./usage-spool.ts";
import type { Seen } from "./usage-spool.ts";
import { NO_CALLS, SPOOL_ENV } from "./usage-tally.ts";

/** Wraps rules, functions and plugins so each call is counted, to find the ones nothing uses. */
export interface UsageMeter {
  readonly rules: <Name extends string, Rule>(
    rules: Readonly<Record<Name, Rule>>,
  ) => Readonly<Record<Name, Rule>>;
  readonly functions: <Name extends string, Value>(
    functions: Readonly<Record<Name, Value>>,
  ) => Readonly<Record<Name, Value>>;
  readonly plugins: <Plugin extends RulePlugin>(
    plugins: Readonly<Record<string, Plugin>>,
  ) => Readonly<Record<string, Plugin>>;
  readonly within: (prefix: string) => UsageMeter;
}

/** A lint plugin, read for its rules. */
export interface RulePlugin {
  readonly rules?: Readonly<Record<string, unknown>> | undefined;
}

/** A rule or function that was wrapped for counting, with the module it comes from. */
interface Declared {
  readonly moduleUrl: string;
  readonly kind: string;
  readonly name: string;
}

/** Any function. */
type Callable = (...args: readonly unknown[]) => unknown;

/**
 * Properties through which a linter runs a rule, which are the calls to count.
 * @hime5 node-repo.usage-meter.rule-entries
 */
const RULE_ENTRIES = ["create", "createOnce", "check", "linter", "fixer"] as const;

/**
 * Kind of a counted lint rule.
 * @hime5 node-repo.usage-meter.rule-kind
 */
const RULE = "rule";

/**
 * Kind of a counted function.
 * @hime5 node-repo.usage-meter.function-kind
 */
const FUNCTION = "function";

/**
 * Count added for each call.
 * @hime5 node-repo.usage-meter.one-call
 */
const ONE_CALL = 1;

/**
 * Separates a plugin name from a rule name.
 * @hime5 node-repo.usage-meter.prefix-separator
 */
const PREFIX_SEPARATOR = "/";

/**
 * Separates the parts of a usage key, chosen so it never appears in them.
 * @hime5 node-repo.usage-meter.key-separator
 */
const KEY_SEPARATOR = "\u0000";

/**
 * Meter used when no spool is configured, which counts nothing.
 * @hime5 node-repo.usage-meter.idle
 */
const idle: UsageMeter = {
  rules: (rules) => rules,
  functions: (functions) => functions,
  plugins: (plugins) => plugins,
  within: () => idle,
};

/**
 * Every rule and function wrapped in this process, by key.
 * @hime5 node-repo.usage-meter.declared
 */
const declared = new Map<string, Declared>();

/**
 * How many times each wrapped rule or function was called, by key.
 * @hime5 node-repo.usage-meter.calls
 */
const calls = new Map<string, number>();

/**
 * Whether usage was already written and whether writing on exit is scheduled.
 * @hime5 node-repo.usage-meter.state
 */
const state = { flushed: false, scheduled: false };

/**
 * Directory usage is written to, when metering is turned on.
 * @hime5 node-repo.usage-meter.spool-setting
 */
const spoolSetting = Config.NonEmptyString(SPOOL_ENV).pipe(
  Config.option,
  Effect.runSyncExit,
  Exit.match({
    onSuccess: (value) => value,
    onFailure: () => Option.none<string>(),
  }),
);

/** Tells whether a value is a function. */
const isCallable = (value: unknown): value is Callable => Predicate.isFunction(value);

/** Identifies a wrapped rule or function across processes. */
const keyOf = ({ moduleUrl, kind, name }: Declared): string =>
  Arr.join([moduleUrl, kind, name], KEY_SEPARATOR);

/** Adds one call to a key. */
const countCall = (key: string): void => {
  const next = (calls.get(key) ?? NO_CALLS) + ONE_CALL;
  calls.set(key, next);
};

/** Wraps a function so its calls are counted, keeping its own properties. */
const counted = <Value extends Callable>(key: string, callable: Value): Value =>
  Object.assign(function countedCall(this: unknown, ...args: readonly unknown[]): unknown {
    countCall(key);
    return callable.call(this, ...args);
  }, callable);

/** Wraps a rule so the calls a linter makes into it are counted. */
const ruleCounted = <Rule>(key: string, rule: Rule): Rule => {
  if (isCallable(rule)) {
    return counted(key, rule);
  }
  if (!Predicate.isObject(rule)) {
    return rule;
  }
  const entries = pipe(
    RULE_ENTRIES,
    Arr.flatMap((entry) =>
      pipe(
        Option.liftPredicate(Rec.get({ ...rule }, entry), Option.isSome),
        Option.flatMap((found) => Option.liftPredicate(found.value, isCallable)),
        Option.map((callable) => [entry, counted(key, callable)] as const),
        Option.toArray,
      ),
    ),
  );
  if (Arr.isReadonlyArrayEmpty(entries)) {
    return rule;
  }
  return { ...rule, ...Rec.fromEntries(entries) };
};

/** Wraps a value so its calls are counted, if it is a function. */
const functionCounted = <Value>(key: string, value: Value): Value => {
  if (isCallable(value)) {
    return counted(key, value);
  }
  return value;
};

/**
 * Writes the declared rules and functions with their call counts to the spool, once.
 * @hime5 node-repo.usage-meter.flush-usage
 */
export const flushUsage: Effect.Effect<void> = Effect.suspend(() => {
  if (state.flushed || Option.isNone(spoolSetting)) {
    return Effect.void;
  }
  state.flushed = true;
  const seen = pipe(
    [...declared],
    Arr.map(([key, exported]): Seen => ({ ...exported, calls: calls.get(key) ?? NO_CALLS })),
  );
  return spoolWritten(spoolSetting.value)(seen);
});

/** Writes usage when the process is about to exit. */
const flushOnExit = (): void => {
  if (state.scheduled) {
    return;
  }
  state.scheduled = true;
  process.once("beforeExit", () => {
    Effect.runFork(flushUsage);
  });
};

/** Joins a prefix and a name, dropping an empty prefix. */
const qualified = (prefix: string, name: string): string =>
  pipe([prefix, name], Arr.filter(Str.isNonEmpty), Arr.join(PREFIX_SEPARATOR));

/** Wraps every named value with a counting wrapper and declares it. */
const wrapped =
  (moduleUrl: string, prefix: string, kind: string) =>
  <Name extends string, Value>(
    wrap: (key: string, value: Value) => Value,
  ): ((names: Readonly<Record<Name, Value>>) => Readonly<Record<Name, Value>>) =>
  (names) => {
    flushOnExit();
    return pipe(
      names,
      Rec.map((value: Value, name: Name) => {
        const exported: Declared = { moduleUrl, kind, name: qualified(prefix, name) };
        declared.set(keyOf(exported), exported);
        return wrap(keyOf(exported), value);
      }),
    );
  };

/** Builds a meter that counts calls under a module and prefix. */
const meterOf = (moduleUrl: string, prefix: string): UsageMeter => {
  const rules: UsageMeter["rules"] = (named) =>
    wrapped(moduleUrl, prefix, RULE)(ruleCounted)(named);
  const plugins: UsageMeter["plugins"] = (named) =>
    pipe(
      named,
      Rec.map((plugin, name) =>
        pipe(
          Option.fromUndefinedOr(plugin.rules),
          Option.match({
            onNone: () => plugin,
            onSome: (pluginRules) => ({
              ...plugin,
              rules: meterOf(moduleUrl, qualified(prefix, name)).rules(pluginRules),
            }),
          }),
        ),
      ),
    );
  return {
    rules,
    functions: (named) => wrapped(moduleUrl, prefix, FUNCTION)(functionCounted)(named),
    plugins,
    within: (inner) => meterOf(moduleUrl, qualified(prefix, inner)),
  };
};

/**
 * Gives a module a meter that counts calls when metering is turned on and changes nothing
 * otherwise.
 */
export const usageMeter = (moduleUrl: string): UsageMeter =>
  pipe(
    spoolSetting,
    Option.match({
      onNone: () => idle,
      onSome: () => meterOf(moduleUrl, ""),
    }),
  );
