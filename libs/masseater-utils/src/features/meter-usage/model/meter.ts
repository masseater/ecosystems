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

import { spoolWritten } from "./spool.ts";
import type { Seen } from "./spool.ts";
import { NO_CALLS, SPOOL_ENV } from "./tally.ts";

/** Wraps the names one library exports so that each call is counted while a spool is set. */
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

/** A plugin of a lint engine: a set of rules named after the plugin. */
export interface RulePlugin {
  readonly rules?: Readonly<Record<string, unknown>> | undefined;
}

/** One exported name as the meter first sees it, before the package that holds it is known. */
interface Declared {
  readonly moduleUrl: string;
  readonly kind: string;
  readonly name: string;
}

type Callable = (...args: readonly unknown[]) => unknown;

/** @msch usage-meter-rule-entries */
const RULE_ENTRIES = ["create", "createOnce", "check", "linter", "fixer"] as const;

/** @msch usage-meter-kind-rule */
const RULE = "rule";

/** @msch usage-meter-kind-function */
const FUNCTION = "function";

/** @msch usage-meter-one-call */
const ONE_CALL = 1;

/** @msch usage-meter-prefix-separator */
const PREFIX_SEPARATOR = "/";

/** @msch usage-meter-key-separator */
const KEY_SEPARATOR = "\u0000";

/** The meter that a process without a spool gets, which returns every name as it is. */
const idle: UsageMeter = {
  rules: (rules) => rules,
  functions: (functions) => functions,
  plugins: (plugins) => plugins,
  within: () => idle,
};

/** The names this copy of the module has seen, by the key that `keyOf` gives. */
const declared = new Map<string, Declared>();

/** How many times each seen name was called, by the key that `keyOf` gives. */
const calls = new Map<string, number>();

/** Whether this copy of the module has written its counters or arranged to write them. */
const state = { flushed: false, scheduled: false };

const spoolSetting = Exit.match(
  Effect.runSyncExit(Config.NonEmptyString(SPOOL_ENV).pipe(Config.option)),
  {
    onSuccess: (value) => value,
    onFailure: () => Option.none<string>(),
  },
);

const isCallable = (value: unknown): value is Callable => Predicate.isFunction(value);

const keyOf = ({ moduleUrl, kind, name }: Declared): string =>
  Arr.join([moduleUrl, kind, name], KEY_SEPARATOR);

const countCall = (key: string): void => {
  const next = (calls.get(key) ?? NO_CALLS) + ONE_CALL;
  calls.set(key, next);
};

const counted = <Value extends Callable>(key: string, callable: Value): Value =>
  Object.assign(function countedCall(this: unknown, ...args: readonly unknown[]): unknown {
    countCall(key);
    return callable.call(this, ...args);
  }, callable);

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

const functionCounted = <Value>(key: string, value: Value): Value => {
  if (isCallable(value)) {
    return counted(key, value);
  }
  return value;
};

/**
 * Writes what this process counted to the spool once. A failure to write drops the counters,
 * because usage is never worth failing the command that is being measured.
 * @returns {Effect.Effect<void>} An effect that writes the spool file, or does nothing without a spool or after a write.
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

const flushOnExit = (): void => {
  if (state.scheduled) {
    return;
  }
  state.scheduled = true;
  process.once("beforeExit", () => {
    Effect.runFork(flushUsage);
  });
};

const qualified = (prefix: string, name: string): string =>
  pipe([prefix, name], Arr.filter(Str.isNonEmpty), Arr.join(PREFIX_SEPARATOR));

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
 * Returns the meter of the package that holds `moduleUrl`. Without `USAGE_METER_SPOOL` it returns
 * every name unchanged, so a process that does not ask for usage pays nothing for each call.
 * @param {string} moduleUrl - The `import.meta.url` of a module inside the package whose names are counted.
 * @returns {UsageMeter} The meter that wraps rules and functions of that package.
 */
export const usageMeter = (moduleUrl: string): UsageMeter =>
  pipe(
    spoolSetting,
    Option.match({
      onNone: () => idle,
      onSome: () => meterOf(moduleUrl, ""),
    }),
  );
