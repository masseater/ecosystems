import { settingOf } from "@r_masseater/lint-host";
import type { Setting } from "@r_masseater/lint-host";
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { LintConfig, Plugin, Rule } from "./types.ts";

/**
 * Character between plugin name and rule name in a rule id.
 * @hime5 fumx.resolve.separator
 */
const SEPARATOR = "/";

/**
 * Offset of the plugin name at the beginning of a rule id.
 * @hime5 fumx.resolve.start
 */
const START = 0;

/**
 * Default for a rule the config does not mention: it runs and reports errors.
 * @hime5 fumx.resolve.enabled
 */
const ENABLED: Setting = settingOf("error");

/** Rule ready to run, with its full id and the severity and options the config gives it. */
export interface ResolvedRule {
  readonly id: string;
  readonly rule: Rule;
  readonly setting: Setting;
}

/** Plugin name paired with the plugin it names in the config. */
type PluginEntry = readonly [string, Plugin];

/** Joins a plugin name and rule name into the id used in config and reports. */
const idOf = (plugin: string, name: string): string => `${plugin}${SEPARATOR}${name}`;

/** Plugin part of a rule id, or the whole id when it has no slash. */
const pluginOf = (id: string): string =>
  pipe(
    Str.indexOf(SEPARATOR)(id),
    Option.match({
      onNone: () => id,
      onSome: (slash) => Str.slice(START, slash)(id),
    }),
  );

/** Rules of one plugin with their configured settings, leaving out those turned off. */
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

/** Every enabled rule of every configured plugin, with its settings. */
export const resolve = (config: LintConfig): readonly ResolvedRule[] =>
  pipe(Rec.toEntries(config.plugins ?? {}), Arr.flatMap(rulesOf(config)));

/**
 * Plugins named in rule settings but missing from the configured plugins, reported as config
 * mistakes.
 */
export const unknownPlugins = (config: LintConfig): readonly string[] =>
  pipe(
    Rec.keys(config.rules ?? {}),
    Arr.map(pluginOf),
    Arr.filter((plugin) => !Rec.has(config.plugins ?? {}, plugin)),
    Arr.dedupe,
  );

/** Rule part of a rule id after the slash, or empty text when there is none. */
const ruleNameOf = (id: string): string =>
  pipe(
    Str.indexOf(SEPARATOR)(id),
    Option.match({
      onNone: () => "",
      onSome: (slash) => Str.slice(slash + SEPARATOR.length)(id),
    }),
  );

/**
 * Tells whether a configured rule id exists in its plugin, accepting ids of unconfigured plugins
 * which are reported separately.
 */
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

/** Rule ids in the settings that their plugin does not provide. */
export const unknownRules = (config: LintConfig): readonly string[] =>
  pipe(
    Rec.keys(config.rules ?? {}),
    Arr.filter((id) => !isKnownRule(config)(id)),
  );
