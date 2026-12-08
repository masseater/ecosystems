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

/** @hime5 oxlint-typed-rules.react.config */
export interface Config {
  readonly rules?: Readonly<Record<string, unknown>> | undefined;
}

/** @hime5 oxlint-typed-rules.react.config-name */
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

/** @hime5 oxlint-typed-rules.react.configs-type */
export type Configs = Readonly<Record<ConfigName, Config>>;

/** @hime5 oxlint-typed-rules.react.react-plugin */
export type ReactPlugin = Plugin & {
  readonly meta: { readonly name: string };
  readonly configs: Configs;
};

/** @hime5 oxlint-typed-rules.react.prefix */
const PREFIX = "@eslint-react/";

/** @hime5 oxlint-typed-rules.react.upstream-configs */
const upstreamConfigs: Readonly<Record<ConfigName, unknown>> = eslintReact.configs;

/** @hime5 oxlint-typed-rules.react.configs */
const configs: Configs = pipe(
  upstreamConfigs,
  Record.map((config) => ({ rules: Option.getOrUndefined(rulesOf(config)) })),
);

/** @hime5 oxlint-typed-rules.react.upstream-rules */
const upstreamRules: Readonly<Record<string, unknown>> = Option.fromNullishOr(
  eslintReact.rules,
).pipe(Option.getOrElse(() => ({})));

/** @hime5 oxlint-typed-rules.react.type-checked-ids */
const typeCheckedIds = Option.fromNullishOr(configs["disable-type-checked"].rules).pipe(
  Option.map(Record.keys),
  Option.getOrElse((): readonly string[] => []),
  Arr.map(Str.replace(PREFIX, "")),
);

/** @hime5 oxlint-typed-rules.react.type-checked-rules */
const typeCheckedRules: ReadonlySet<unknown> = new Set(
  pipe(
    typeCheckedIds,
    Arr.flatMap((id) => Option.toArray(Record.get(upstreamRules, id))),
  ),
);

const withTypes = (rule: TypedRule): CreateRule =>
  Option.liftPredicate(rule, (candidate) => typeCheckedRules.has(candidate)).pipe(
    Option.match({ onSome: withTypeInformation, onNone: () => withOptionalTypeInformation(rule) }),
  );

/** @hime5 oxlint-typed-rules.react.plugin */
const plugin: ReactPlugin = {
  meta: { name: "@eslint-react" },
  configs,
  rules: usageMeter(import.meta.url)
    .within("@eslint-react")
    .rules(pipe(upstreamRules, Record.filter(isTypedRule), Record.map(withTypes))),
};

export default plugin;
