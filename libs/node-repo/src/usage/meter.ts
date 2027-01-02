import {
  Array as Arr,
  Config,
  Effect,
  Exit,
  MutableHashMap,
  MutableRef,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  flow,
  pipe,
} from "effect";

import { spoolWritten } from "./spool.ts";
import type { Seen } from "./spool.ts";
import { NO_CALLS, SPOOL_ENV } from "./tally.ts";

/** @hime5 node-repo.usage.meter.usage-meter */
interface UsageMeter {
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

/** @hime5 node-repo.usage.meter.rule-plugin */
interface RulePlugin {
  readonly rules?: Readonly<Record<string, unknown>> | undefined;
}

/** @hime5 node-repo.usage.meter.declared-type */
interface Declared {
  readonly moduleUrl: string;
  readonly kind: string;
  readonly name: string;
}

type Callable = typeof Function.prototype;

/** @hime5 node-repo.usage.meter.rule-entries */
const RULE_ENTRIES = ["create", "createOnce", "check", "linter", "fixer"] as const;

/** @hime5 node-repo.usage.meter.rule-kind */
const RULE = "rule";

/** @hime5 node-repo.usage.meter.function-kind */
const FUNCTION = "function";

/** @hime5 node-repo.usage.meter.prefix-separator */
const PREFIX_SEPARATOR = "/";

/** @hime5 node-repo.usage.meter.key-separator */
const KEY_SEPARATOR = "\u0000";

/** @hime5 node-repo.usage.meter.idle */
const idle: UsageMeter = {
  rules: (rules) => rules,
  functions: (functions) => functions,
  plugins: (plugins) => plugins,
  within: () => idle,
};

/** @hime5 node-repo.usage.meter.counts */
type Counts = MutableHashMap.MutableHashMap<
  string,
  Readonly<{ exported: Declared; calls: MutableRef.MutableRef<number> }>
>;

/** @hime5 node-repo.usage.meter.calls */
type Calls = MutableRef.MutableRef<number>;

/** @hime5 node-repo.usage.meter.process-counts */
const processCounts: Counts = MutableHashMap.empty();

/** @hime5 node-repo.usage.meter.state */
const state = { flushed: false, scheduled: false };

/** @hime5 node-repo.usage.meter.spool-setting */
const spoolSetting = Config.NonEmptyString(SPOOL_ENV).pipe(
  Config.option,
  Effect.runSyncExit,
  Exit.match({
    onSuccess: (value) => value,
    onFailure: () => Option.none<string>(),
  }),
);

const keyOf = ({ moduleUrl, kind, name }: Declared): string =>
  Arr.join([moduleUrl, kind, name], KEY_SEPARATOR);

const counted = <Value extends Callable>(calls: Calls, callable: Value): Value =>
  Object.assign(function countedCall(this: unknown, ...args: readonly unknown[]): unknown {
    MutableRef.increment(calls);
    return callable.call(this, ...args);
  }, callable);

const ruleCounted = <Rule>(calls: Calls, rule: Rule): Rule => {
  if (Predicate.isFunction(rule)) {
    return counted(calls, rule);
  }
  if (!Predicate.isObject(rule)) {
    return rule;
  }
  const entries = pipe(
    RULE_ENTRIES,
    Arr.flatMap((entry) =>
      pipe(
        Option.liftPredicate(Rec.get({ ...rule }, entry), Option.isSome),
        Option.flatMap((found) => Option.liftPredicate(found.value, Predicate.isFunction)),
        Option.map((callable) => [entry, counted(calls, callable)] as const),
        Option.toArray,
      ),
    ),
  );
  if (Arr.isReadonlyArrayEmpty(entries)) {
    return rule;
  }
  return { ...rule, ...Rec.fromEntries(entries) };
};

const functionCounted = <Value>(calls: Calls, value: Value): Value => {
  if (Predicate.isFunction(value)) {
    return counted(calls, value);
  }
  return value;
};

/** @hime5 node-repo.usage.meter.flush-usage */
export const flushUsage: Effect.Effect<void> = Effect.suspend(() => {
  if (state.flushed || Option.isNone(spoolSetting)) {
    return Effect.void;
  }
  state.flushed = true;
  const seen = pipe(
    processCounts,
    MutableHashMap.values,
    Arr.fromIterable,
    Arr.map(({ exported, calls }): Seen => ({ ...exported, calls: calls.current })),
  );
  return spoolWritten(spoolSetting.value)(seen);
});

/** @hime5 node-repo.usage.meter.flush-on-exit */
const flushOnExit = Effect.sync(() => {
  if (state.scheduled) {
    return;
  }
  state.scheduled = true;
  process.once("beforeExit", () => {
    Effect.runFork(flushUsage);
  });
});

const qualified = (prefix: string, name: string): string =>
  pipe([prefix, name], Arr.filter(Str.isNonEmpty), Arr.join(PREFIX_SEPARATOR));

/** @hime5 node-repo.usage.meter.export-place */
interface ExportPlace {
  readonly counts: Counts;
  readonly moduleUrl: string;
  readonly prefix: string;
}

const callsOf = (counts: Counts, exported: Declared): Calls =>
  pipe(
    MutableHashMap.get(counts, keyOf(exported)),
    Option.match({
      onSome: ({ calls }) => calls,
      onNone: () => {
        const calls = MutableRef.make(NO_CALLS);
        MutableHashMap.set(counts, keyOf(exported), { exported, calls });
        return calls;
      },
    }),
  );

const wrapped =
  ({ counts, moduleUrl, prefix }: ExportPlace, kind: string) =>
  <Name extends string, Value>(
    wrap: (calls: Calls, value: Value) => Value,
  ): ((names: Readonly<Record<Name, Value>>) => Readonly<Record<Name, Value>>) =>
    Rec.map((value: Value, name: Name) =>
      wrap(callsOf(counts, { moduleUrl, kind, name: qualified(prefix, name) }), value),
    );

const meterOf = (place: ExportPlace): UsageMeter => {
  const within = (inner: string): UsageMeter =>
    meterOf({ ...place, prefix: qualified(place.prefix, inner) });
  const plugins: UsageMeter["plugins"] = (named) =>
    pipe(
      named,
      Rec.map((plugin, name) =>
        pipe(
          Option.fromUndefinedOr(plugin.rules),
          Option.match({
            onNone: () => plugin,
            onSome: (pluginRules) => ({ ...plugin, rules: within(name).rules(pluginRules) }),
          }),
        ),
      ),
    );
  return {
    rules: (named) => wrapped(place, RULE)(ruleCounted)(named),
    functions: (named) => wrapped(place, FUNCTION)(functionCounted)(named),
    plugins,
    within,
  };
};

const meterFor = (moduleUrl: string): Effect.Effect<UsageMeter> =>
  pipe(
    spoolSetting,
    Option.match({
      onNone: () => Effect.succeed(idle),
      onSome: () =>
        Effect.as(flushOnExit, meterOf({ counts: processCounts, moduleUrl, prefix: "" })),
    }),
  );

export const usageMeter = flow(meterFor, Effect.runSync);
