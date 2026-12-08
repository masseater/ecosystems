import { settingOf } from "@r_masseater/lint-host";
import type { Setting } from "@r_masseater/lint-host";
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { LintConfig, Plugin, Rule } from "./types.ts";

/** @hime5 fumx.resolve.separator */
const SEPARATOR = "/";

/** @hime5 fumx.resolve.start */
const START = 0;

/** @hime5 fumx.resolve.enabled */
const ENABLED: Setting = settingOf("error");

/** @hime5 fumx.resolve.resolved-rule */
export interface ResolvedRule {
  readonly id: string;
  readonly rule: Rule;
  readonly setting: Setting;
}

/** @hime5 fumx.resolve.plugin-entry */
type PluginEntry = readonly [string, Plugin];

const idOf = (plugin: string, name: string): string => `${plugin}${SEPARATOR}${name}`;

const pluginOf = (id: string): string =>
  pipe(
    Str.indexOf(SEPARATOR)(id),
    Option.match({
      onNone: () => id,
      onSome: (slash) => Str.slice(START, slash)(id),
    }),
  );

const rulesOf =
  (config: LintConfig) =>
  ([plugin, value]: PluginEntry): readonly ResolvedRule[] =>
    pipe(
      Rec.toEntries(value.rules),
      Arr.map(([name, rule]): ResolvedRule => {
        const id = idOf(plugin, name);
        return {
          id,
          rule,
          setting: pipe(
            config.rules ?? {},
            Rec.get(id),
            Option.map(settingOf),
            Option.getOrElse(() => ENABLED),
          ),
        };
      }),
      Arr.filter(({ setting }) => setting.severity !== "off"),
    );

export const resolve = (config: LintConfig): readonly ResolvedRule[] =>
  pipe(Rec.toEntries(config.plugins ?? {}), Arr.flatMap(rulesOf(config)));

export const unknownPlugins = (config: LintConfig): readonly string[] =>
  pipe(
    Rec.keys(config.rules ?? {}),
    Arr.map(pluginOf),
    Arr.filter((plugin) => !Rec.has(config.plugins ?? {}, plugin)),
    Arr.dedupe,
  );

const ruleNameOf = (id: string): string =>
  pipe(
    Str.indexOf(SEPARATOR)(id),
    Option.match({
      onNone: () => "",
      onSome: (slash) => Str.slice(slash + SEPARATOR.length)(id),
    }),
  );

const isKnownRule =
  (config: LintConfig) =>
  (id: string): boolean =>
    pipe(
      Rec.get(config.plugins ?? {}, pluginOf(id)),
      Option.match({
        onNone: () => true,
        onSome: (plugin) => Rec.has(plugin.rules, ruleNameOf(id)),
      }),
    );

export const unknownRules = (config: LintConfig): readonly string[] =>
  pipe(
    Rec.keys(config.rules ?? {}),
    Arr.filter((id) => !isKnownRule(config)(id)),
  );
