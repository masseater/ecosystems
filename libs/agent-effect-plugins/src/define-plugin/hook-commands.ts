import {
  Array as Arr,
  Effect,
  Number as Num,
  Option,
  Predicate,
  Record,
  String as Str,
  pipe,
} from "effect";

import { HookInputs } from "#/claude/index.ts";
import type { HookEvent } from "#/claude/index.ts";

import type { HookData, PluginData, TriggerData } from "./definition.ts";
import { HookOutsidePlugin } from "./errors.ts";

/** @hime5 agent-effect-plugins.hook-commands.install-timeout */
export const INSTALL_TIMEOUT = 120;

/** @hime5 agent-effect-plugins.hook-commands.hooks-dir */
const HOOKS_DIR = "hooks/";

/** @hime5 agent-effect-plugins.hook-commands.hooks-dir-length */
const HOOKS_DIR_LENGTH = Str.length(HOOKS_DIR);

/** @hime5 agent-effect-plugins.hook-commands.event-trigger */
export type EventTrigger = readonly [HookEvent, TriggerData];

export const rootOf = (entry: string): string => new URL(".", entry).href;

export const moduleIn = (root: string, hook: HookData): Effect.Effect<string, HookOutsidePlugin> =>
  pipe(
    Option.liftPredicate(hook.entry, Str.startsWith(root)),
    Option.map(Str.slice(root.length)),
    Effect.fromOption,
    Effect.mapError(() => HookOutsidePlugin.make({ hook: hook.entry, root })),
  );

const triggerOf =
  (on: HookData["on"]) =>
  (event: HookEvent): Option.Option<EventTrigger> =>
    pipe(
      Option.fromUndefinedOr(on[event]),
      Option.map((trigger: TriggerData): EventTrigger => [event, trigger]),
    );

export const triggersOf = (on: HookData["on"]): readonly EventTrigger[] =>
  pipe(Record.keys(HookInputs), Arr.map(triggerOf(on)), Arr.getSomes);

export const timeoutOf = (hook: HookData, trigger: TriggerData): Option.Option<number> =>
  Option.firstSomeOf([
    Option.fromUndefinedOr(trigger.timeout),
    Option.fromUndefinedOr(hook.timeout),
  ]);

export const fromHooksDir = (module: string): string =>
  pipe(
    Option.liftPredicate(module, Str.startsWith(HOOKS_DIR)),
    Option.map(Str.slice(HOOKS_DIR_LENGTH)),
    Option.getOrElse(() => `../${module}`),
  );

const sessionStartTimeout = (timeout: Option.Option<number>): Option.Option<number> =>
  Option.some(
    pipe(
      timeout,
      Option.getOrElse(() => INSTALL_TIMEOUT),
      Num.max(INSTALL_TIMEOUT),
    ),
  );

export const installTimeoutOf = (
  event: HookEvent,
  timeout: Option.Option<number>,
): Option.Option<number> =>
  pipe(
    Option.liftPredicate(event, (name) => name === "SessionStart"),
    Option.match({ onNone: () => timeout, onSome: () => sessionStartTimeout(timeout) }),
  );

/** @hime5 agent-effect-plugins.hook-commands.process-millis-per-second */
const PROCESS_MILLIS_PER_SECOND = 900;

const processTimeoutOf = (seconds: number): string =>
  `--process-timeout=${String(Math.floor(seconds * PROCESS_MILLIS_PER_SECOND))}ms`;

export const nodeFlagsOf = (hook: HookData, timeout: Option.Option<number>): readonly string[] => [
  ...(hook.node ?? []),
  ...pipe(timeout, Option.map(processTimeoutOf), Option.toArray),
];

const bundled = (hook: HookData): boolean => Option.isSome(Option.fromUndefinedOr(hook.command));

/** @hime5 agent-effect-plugins.hook-commands.launch */
export interface Launch {
  readonly file: string;
  readonly args: readonly string[];
}

export const launchOf = (module: string, hook: HookData): Launch =>
  Option.match(Option.fromUndefinedOr(hook.command), {
    onNone: () => ({ file: module, args: [] }),
    onSome: (command) => ({ file: Arr.headNonEmpty(command), args: Arr.tailNonEmpty(command) }),
  });

export const asyncOf = (hook: HookData): Partial<Readonly<{ async: true }>> =>
  Option.match(Option.liftPredicate(hook.async, Predicate.isTruthy), {
    onNone: () => ({}),
    onSome: () => ({ async: true }),
  });

const startsSession = (hooks: readonly HookData[]): boolean =>
  pipe(
    hooks,
    Arr.filter(Predicate.not(bundled)),
    Arr.some((hook) => Option.isSome(Option.fromUndefinedOr(hook.on.SessionStart))),
  );

export const installsDependencies = (plugin: PluginData): boolean =>
  plugin.installDependencies === true;

export const needsInstallOnly = (plugin: PluginData): boolean =>
  installsDependencies(plugin) && !startsSession(plugin.hooks ?? []);

export const perHook = <Built, Failure>(
  plugin: PluginData,
  build: (root: string, installs: boolean, hook: HookData) => Effect.Effect<Built, Failure>,
): Effect.Effect<Built[], Failure> => {
  const root = rootOf(plugin.entry);
  const installs = installsDependencies(plugin);
  return Effect.forEach(
    plugin.hooks ?? [],
    (hook) => build(root, installs && !bundled(hook), hook),
    {
      concurrency: 1,
    },
  );
};
