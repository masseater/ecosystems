import { settingOf } from "@r_masseater/lint-host";
import { usageMeter } from "@r_masseater/node-repo/usage-meter";
import { matcher, selects } from "@r_masseater/path-kit";
import { Array as Arr, Function as Fn, Option, Record as Rec, String as Str, pipe } from "effect";

import type {
  Fu4Config,
  Override,
  Rule,
  RuleEntry,
  RuleOptions,
  Severity,
} from "#/config/index.ts";

/**
 * Character between the plugin name and the rule name in a qualified rule id.
 * @hime5 fu4.resolve.rule-id-separator
 */
const SEPARATOR = "/";

/**
 * Index where the plugin name begins inside a qualified rule id.
 * @hime5 fu4.resolve.plugin-name-start
 */
const START = 0;

/** A rule that will run on a file, with the severity and options its config gave it. */
export interface ActiveRule {
  readonly id: string;
  readonly rule: Rule;
  readonly severity: Exclude<Severity, "off">;
  readonly options: RuleOptions;
}

/** A rule id the config turns on for a file, before its implementation is looked up. */
interface Enabled {
  readonly id: string;
  readonly severity: Exclude<Severity, "off">;
  readonly options: RuleOptions;
}

/** Keeps a configured rule only when its severity is not off, reading its severity and options. */
const enabled = ([id, entry]: readonly [string, RuleEntry]): readonly Enabled[] => {
  const { severity, options } = settingOf(entry);
  if (severity === "off") {
    return [];
  }
  return [{ id, severity, options }];
};

/** Tells whether an override's file patterns select the given path. */
const applies =
  (path: string) =>
  (override: Override): boolean =>
    selects(override.files)(path);

/** Tells whether a path matches the config's ignore patterns, so no rule runs on it. */
export const isIgnored =
  (config: Fu4Config) =>
  (path: string): boolean =>
    matcher(config.ignores ?? [])(path);

/**
 * Merges the base rule entries with every override that selects the path, later overrides winning.
 */
export const entriesFor =
  (config: Fu4Config) =>
  (path: string): Readonly<Record<string, RuleEntry>> => {
    const merged: Record<string, RuleEntry> = { ...config.rules };
    for (const override of pipe(config.overrides ?? [], Arr.filter(applies(path)))) {
      Object.assign(merged, override.rules);
    }
    return merged;
  };

/**
 * Wraps the configured plugins once per plugin set so each rule use is counted by the usage meter.
 */
const meteredPlugins = Fn.memoize((plugins: NonNullable<Fu4Config["plugins"]>) =>
  usageMeter(import.meta.url).plugins(plugins),
);

/** Looks up a rule implementation from its plugin-qualified id among the metered plugins. */
const ruleOf =
  (config: Fu4Config) =>
  (id: string): Option.Option<Rule> =>
    pipe(
      Str.indexOf(SEPARATOR)(id),
      Option.flatMap((at) =>
        pipe(
          Rec.get(meteredPlugins(config.plugins ?? {}), Str.slice(START, at)(id)),
          Option.flatMap((plugin) => Rec.get(plugin.rules, Str.slice(at + SEPARATOR.length)(id))),
        ),
      ),
    );

/** Pairs an enabled entry with its rule implementation, dropping ids no plugin provides. */
const activate =
  (config: Fu4Config) =>
  (entry: Enabled): readonly ActiveRule[] =>
    pipe(
      ruleOf(config)(entry.id),
      Option.map((rule): ActiveRule => ({ ...entry, rule })),
      Option.toArray,
    );

/**
 * Lists the rules that run on a path with their severity and options, after applying overrides and
 * dropping rules turned off.
 */
export const activeRules =
  (config: Fu4Config) =>
  (path: string): readonly ActiveRule[] =>
    pipe(
      Rec.toEntries(entriesFor(config)(path)),
      Arr.flatMap(enabled),
      Arr.flatMap(activate(config)),
    );
