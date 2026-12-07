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

/**
 * Seconds a SessionStart hook is given at least, so installing the plugin's dependencies can
 * finish.
 * @hime5 agent-effect-plugins.hook-commands.install-timeout
 */
export const INSTALL_TIMEOUT = 120;

/**
 * Plugin folder that holds the hook scripts and the generated hook configuration.
 * @hime5 agent-effect-plugins.hook-commands.hooks-dir
 */
const HOOKS_DIR = "hooks/";

/**
 * Characters to drop from a module path to make it relative to the hooks folder.
 * @hime5 agent-effect-plugins.hook-commands.hooks-dir-length
 */
const HOOKS_DIR_LENGTH = Str.length(HOOKS_DIR);

/** A hook event paired with the trigger settings a hook declared for it. */
export type EventTrigger = readonly [HookEvent, TriggerData];

/** Plugin root URL, the folder of the plugin's entry module. */
export const rootOf = (entry: string): string => new URL(".", entry).href;

/**
 * Path of a hook module relative to the plugin root, failing when the hook lives outside the
 * plugin.
 */
export const moduleIn = (root: string, hook: HookData): Effect.Effect<string, HookOutsidePlugin> =>
  pipe(
    Option.liftPredicate(hook.entry, Str.startsWith(root)),
    Option.map(Str.slice(root.length)),
    Effect.fromOption,
    Effect.mapError(() => HookOutsidePlugin.make({ hook: hook.entry, root })),
  );

/** Pairs an event with the hook's trigger for it, when the hook declared one. */
const triggerOf =
  (on: HookData["on"]) =>
  (event: HookEvent): Option.Option<EventTrigger> =>
    pipe(
      Option.fromUndefinedOr(on[event]),
      Option.map((trigger: TriggerData): EventTrigger => [event, trigger]),
    );

/** Lists every event a hook declares a trigger for, in the order of the known events. */
export const triggersOf = (on: HookData["on"]): readonly EventTrigger[] =>
  pipe(Record.keys(HookInputs), Arr.map(triggerOf(on)), Arr.getSomes);

/** Timeout of a trigger, falling back to the hook's own. */
export const timeoutOf = (hook: HookData, trigger: TriggerData): Option.Option<number> =>
  Option.firstSomeOf([
    Option.fromUndefinedOr(trigger.timeout),
    Option.fromUndefinedOr(hook.timeout),
  ]);

/** Path of a module as the hooks folder sees it, going up one level for modules outside it. */
export const fromHooksDir = (module: string): string =>
  pipe(
    Option.liftPredicate(module, Str.startsWith(HOOKS_DIR)),
    Option.map(Str.slice(HOOKS_DIR_LENGTH)),
    Option.getOrElse(() => `../${module}`),
  );

/** Raises a SessionStart timeout to at least the dependency install time. */
const sessionStartTimeout = (timeout: Option.Option<number>): Option.Option<number> =>
  Option.some(
    pipe(
      timeout,
      Option.getOrElse(() => INSTALL_TIMEOUT),
      Num.max(INSTALL_TIMEOUT),
    ),
  );

/**
 * Timeout of a hook command once dependency installation is accounted for, which only lengthens
 * SessionStart.
 */
export const installTimeoutOf = (
  event: HookEvent,
  timeout: Option.Option<number>,
): Option.Option<number> =>
  pipe(
    Option.liftPredicate(event, (name) => name === "SessionStart"),
    Option.match({ onNone: () => timeout, onSome: () => sessionStartTimeout(timeout) }),
  );

/** Tells whether a hook runs its own command instead of a module of the plugin. */
const bundled = (hook: HookData): boolean => Option.isSome(Option.fromUndefinedOr(hook.command));

/** Program and arguments a hook command starts. */
export interface Launch {
  readonly file: string;
  readonly args: readonly string[];
}

/** Program and arguments of a hook: its own command when given, else its module. */
export const launchOf = (module: string, hook: HookData): Launch =>
  Option.match(Option.fromUndefinedOr(hook.command), {
    onNone: () => ({ file: module, args: [] }),
    onSome: (command) => ({ file: Arr.headNonEmpty(command), args: Arr.tailNonEmpty(command) }),
  });

/**
 * Settings field that marks a hook to run in the background, present only when the hook asked for
 * it.
 */
export const asyncOf = (hook: HookData): Partial<Readonly<{ async: true }>> =>
  Option.match(Option.liftPredicate(hook.async, Predicate.isTruthy), {
    onNone: () => ({}),
    onSome: () => ({ async: true }),
  });

/**
 * Tells whether some module hook of a plugin already runs at SessionStart, where dependencies get
 * installed.
 */
const startsSession = (hooks: readonly HookData[]): boolean =>
  pipe(
    hooks,
    Arr.filter(Predicate.not(bundled)),
    Arr.some((hook) => Option.isSome(Option.fromUndefinedOr(hook.on.SessionStart))),
  );

/** Tells whether a plugin asked for its npm dependencies to be installed before its hooks run. */
export const installsDependencies = (plugin: PluginData): boolean =>
  plugin.installDependencies === true;

/**
 * Tells whether a plugin needs a SessionStart entry that only installs dependencies, because none
 * of its hooks start there.
 */
export const needsInstallOnly = (plugin: PluginData): boolean =>
  installsDependencies(plugin) && !startsSession(plugin.hooks ?? []);

/**
 * Builds something for each hook of a plugin in order, telling the builder the plugin root and
 * whether that hook goes through the dependency installer.
 */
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
