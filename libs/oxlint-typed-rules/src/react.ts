import eslintReact from "@eslint-react/eslint-plugin";
import { usageMeter } from "@r_masseater/node-repo/usage-meter";
import { Array as Arr, Option, Record, String as Str, pipe } from "effect";
import type { CreateRule, Plugin } from "vite-plus/lint/plugins";

import {
  isTypedRule,
  withOptionalTypeInformation,
  withTypeInformation,
} from "#/typed-rule/index.ts";
import type { TypedRule } from "#/typed-rule/index.ts";
import { rulesOf } from "#/upstream-plugin/index.ts";

/** One upstream config, reduced to the rules it turns on. */
export interface Config {
  readonly rules?: Readonly<Record<string, unknown>> | undefined;
}

/** Names of the configs @eslint-react ships. */
export type ConfigName =
  | "all"
  | "disable-conflict-eslint-plugin-react"
  | "disable-conflict-eslint-plugin-react-hooks"
  | "disable-dom"
  | "disable-experimental"
  | "disable-jsx"
  | "disable-naming-convention"
  | "disable-rsc"
  | "disable-type-checked"
  | "disable-web-api"
  | "dom"
  | "jsx"
  | "naming-convention"
  | "off"
  | "recommended"
  | "recommended-type-checked"
  | "recommended-typescript"
  | "rsc"
  | "strict"
  | "strict-type-checked"
  | "strict-typescript"
  | "web-api"
  | "x";

/** Every @eslint-react config by name. */
export type Configs = Readonly<Record<ConfigName, Config>>;

/** The oxlint plugin wrapping @eslint-react, with its name and configs. */
export type ReactPlugin = Plugin & {
  readonly meta: { readonly name: string };
  readonly configs: Configs;
};

/**
 * Plugin prefix stripped from rule ids to find the upstream rule.
 * @hime5 oxlint-typed-rules.react.prefix
 */
const PREFIX = "@eslint-react/";

/**
 * Configs of @eslint-react as shipped, before reduction to their rules.
 * @hime5 oxlint-typed-rules.react.upstream-configs
 */
const upstreamConfigs: Readonly<Record<ConfigName, unknown>> = eslintReact.configs;

/**
 * Upstream React lint configs reduced to their rules, as oxlint reads them.
 * @hime5 oxlint-typed-rules.react.configs
 */
const configs: Configs = pipe(
  upstreamConfigs,
  Record.map((config) => ({ rules: Option.getOrUndefined(rulesOf(config)) })),
);

/**
 * Rule modules of @eslint-react by id, empty when it ships none.
 * @hime5 oxlint-typed-rules.react.upstream-rules
 */
const upstreamRules: Readonly<Record<string, unknown>> = Option.fromNullishOr(
  eslintReact.rules,
).pipe(Option.getOrElse(() => ({})));

/**
 * Ids of the rules the disable-type-checked config turns off, which need type information.
 * @hime5 oxlint-typed-rules.react.type-checked-ids
 */
const typeCheckedIds = Option.fromNullishOr(configs["disable-type-checked"].rules).pipe(
  Option.map(Record.keys),
  Option.getOrElse((): readonly string[] => []),
  Arr.map(Str.replace(PREFIX, "")),
);

/**
 * Rule modules that require type information, so only they demand a program.
 * @hime5 oxlint-typed-rules.react.type-checked-rules
 */
const typeCheckedRules: ReadonlySet<unknown> = new Set(
  pipe(
    typeCheckedIds,
    Arr.flatMap((id) => Option.toArray(Record.get(upstreamRules, id))),
  ),
);

/**
 * Gives a rule required type information when it is type checked, and optional type information
 * otherwise.
 */
const withTypes = (rule: TypedRule): CreateRule =>
  Option.liftPredicate(rule, (candidate) => typeCheckedRules.has(candidate)).pipe(
    Option.match({ onSome: withTypeInformation, onNone: () => withOptionalTypeInformation(rule) }),
  );

/**
 * The @eslint-react rules wrapped for oxlint with type information and usage metering.
 * @hime5 oxlint-typed-rules.react.plugin
 */
const plugin: ReactPlugin = {
  meta: { name: "@eslint-react" },
  configs,
  rules: usageMeter(import.meta.url)
    .within("@eslint-react")
    .rules(pipe(upstreamRules, Record.filter(isTypedRule), Record.map(withTypes))),
};

export default plugin;
