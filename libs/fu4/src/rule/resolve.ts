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

/** @hime5 fu4.resolve.rule-id-separator Character between the plugin name and the rule name in a qualified rule id. */
const SEPARATOR = "/";

/** @hime5 fu4.resolve.plugin-name-start Index where the plugin name begins inside a qualified rule id. */
const START = 0;

export interface ActiveRule {
  readonly id: string;
  readonly rule: Rule;
  readonly severity: Exclude<Severity, "off">;
  readonly options: RuleOptions;
}

interface Enabled {
  readonly id: string;
  readonly severity: Exclude<Severity, "off">;
  readonly options: RuleOptions;
}

const enabled = ([id, entry]: readonly [string, RuleEntry]): readonly Enabled[] => {
  const { severity, options } = settingOf(entry);
  if (severity === "off") {
    return [];
  }
  return [{ id, severity, options }];
};

const applies =
  (path: string) =>
  (override: Override): boolean =>
    selects(override.files)(path);

export const isIgnored =
  (config: Fu4Config) =>
  (path: string): boolean =>
    matcher(config.ignores ?? [])(path);

export const entriesFor =
  (config: Fu4Config) =>
  (path: string): Readonly<Record<string, RuleEntry>> => {
    const merged: Record<string, RuleEntry> = { ...config.rules };
    for (const override of pipe(config.overrides ?? [], Arr.filter(applies(path)))) {
      Object.assign(merged, override.rules);
    }
    return merged;
  };

const meteredPlugins = Fn.memoize((plugins: NonNullable<Fu4Config["plugins"]>) =>
  usageMeter(import.meta.url).plugins(plugins),
);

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

const activate =
  (config: Fu4Config) =>
  (entry: Enabled): readonly ActiveRule[] =>
    pipe(
      ruleOf(config)(entry.id),
      Option.map((rule): ActiveRule => ({ ...entry, rule })),
      Option.toArray,
    );

export const activeRules =
  (config: Fu4Config) =>
  (path: string): readonly ActiveRule[] =>
    pipe(
      Rec.toEntries(entriesFor(config)(path)),
      Arr.flatMap(enabled),
      Arr.flatMap(activate(config)),
    );
