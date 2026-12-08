import { usageMeter } from "@r_masseater/node-repo/usage-meter";
import {
  Array as Arr,
  Function as Fn,
  Option,
  Predicate,
  Record,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { CreateRule, Plugin } from "vite-plus/lint/plugins";

import { rulesOf } from "./config-rules.ts";

/** Severities an upstream config may give a rule; other entries are dropped. */
const Severities: Schema.Literals<readonly ["error", "warn", "off"]> = Schema.Literals([
  "error",
  "warn",
  "off",
]);

/** Level an upstream config sets a rule to. */
export type Severity = typeof Severities.Type;

/** Rule settings of one named configuration of the wrapped plugin. */
export interface Config {
  readonly rules?: Readonly<Record<string, Severity>> | undefined;
}

/** Oxlint plugin rebuilt from an upstream ESLint plugin, with its name and named configurations. */
export type UpstreamPlugin<ConfigName extends string> = Plugin & {
  readonly meta: { readonly name: string };
  readonly configs: Readonly<Record<ConfigName, Config>>;
};

/** Rules and configurations an upstream ESLint plugin exports. */
export interface Upstream<ConfigName extends string> {
  readonly rules: Readonly<Record<string, unknown>>;
  readonly configs: Readonly<Record<ConfigName, unknown>>;
}

/** Picks and adapts the rules of an upstream plugin that oxlint can run. */
export type RulesOf = (
  rules: Readonly<Record<string, unknown>>,
) => Readonly<Record<string, CreateRule>>;

/** Tells whether an upstream export is a rule object with a create function. */
const isRule = (rule: unknown): rule is CreateRule =>
  Predicate.hasProperty(rule, "create") && Predicate.isFunction(rule.create);

/** Keeps the upstream rules that need no adaptation. */
export const plainRules: RulesOf = Record.filter(isRule);

/** Drops the upstream plugin prefix from a rule key, leaving the bare rule id. */
const ruleIdOf = (key: string): string => Arr.lastNonEmpty(Str.split(key, "/"));

/** Flattens an upstream configuration into rule severities renamed under the plugin's own name. */
const configOf =
  (name: string) =>
  (config: unknown): Config => ({
    rules: pipe(
      Arr.ensure(config),
      Arr.flatMap((entry) => Option.toArray(rulesOf(entry))),
      Arr.flatMap(Record.toEntries),
      Record.fromEntries,
      Record.filter(Schema.is(Severities)),
      Record.mapKeys((key) => `${name}/${ruleIdOf(key)}`),
    ),
  });

/**
 * Argument count at which upstreamPlugin is called data-first rather than curried.
 * @hime5 oxlint-typed-rules.upstream-plugin.data-first-arity
 */
const DATA_FIRST_ARITY_3 = 3;

/**
 * Wraps an upstream ESLint plugin as an oxlint plugin under a chosen name, measuring rule usage.
 */
export const upstreamPlugin: {
  <ConfigName extends string>(
    upstream: Upstream<ConfigName>,
    rulesOfUpstream: RulesOf,
  ): (name: string) => UpstreamPlugin<ConfigName>;
  <ConfigName extends string>(
    name: string,
    upstream: Upstream<ConfigName>,
    rulesOfUpstream: RulesOf,
  ): UpstreamPlugin<ConfigName>;
} = Fn.dual(
  DATA_FIRST_ARITY_3,
  <ConfigName extends string>(
    name: string,
    upstream: Upstream<ConfigName>,
    rulesOfUpstream: RulesOf,
  ): UpstreamPlugin<ConfigName> => ({
    meta: { name },
    configs: pipe(upstream.configs, Record.map(configOf(name))),
    rules: usageMeter(import.meta.url)
      .within(name)
      .rules(rulesOfUpstream(upstream.rules)),
  }),
);
