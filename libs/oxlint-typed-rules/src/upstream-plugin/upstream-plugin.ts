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

const Severities: Schema.Literals<readonly ["error", "warn", "off"]> = Schema.Literals([
  "error",
  "warn",
  "off",
]);

export type Severity = typeof Severities.Type;

/** @hime5 oxlint-typed-rules.upstream-plugin.config */
export interface Config {
  readonly rules?: Readonly<Record<string, Severity>> | undefined;
}

export type UpstreamPlugin<ConfigName extends string> = Plugin & {
  readonly meta: { readonly name: string };
  readonly configs: Readonly<Record<ConfigName, Config>>;
};

export interface Upstream<ConfigName extends string> {
  readonly rules: Readonly<Record<string, unknown>>;
  readonly configs: Readonly<Record<ConfigName, unknown>>;
}

/** @hime5 oxlint-typed-rules.upstream-plugin.rules-of */
export type RulesOf = (
  rules: Readonly<Record<string, unknown>>,
) => Readonly<Record<string, CreateRule>>;

const isRule = (rule: unknown): rule is CreateRule =>
  Predicate.hasProperty(rule, "create") && Predicate.isFunction(rule.create);

export const plainRules: RulesOf = Record.filter(isRule);

const ruleIdOf = (key: string): string => Arr.lastNonEmpty(Str.split(key, "/"));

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

/** @hime5 oxlint-typed-rules.upstream-plugin.data-first-arity */
const DATA_FIRST_ARITY_3 = 3;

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
