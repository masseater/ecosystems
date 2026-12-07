import { Option, Predicate, Result, Schema, pipe } from "effect";

import type { Config } from "#/presets/audit-workflows/config-model.ts";
import { SEVERITIES } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, Persona, Severity } from "#/presets/audit-workflows/finding-model.ts";

import { loadConfig } from "./config-decode.ts";

/**
 * How zizmor audits run: its rule config, persona, minimum severity and confidence, and whether to
 * call GitHub.
 */
export interface ZizmorSettings {
  readonly config: Config;
  readonly persona: Persona;
  readonly minSeverity: Option.Option<Severity>;
  readonly minConfidence: Option.Option<Confidence>;
  readonly online: boolean;
  readonly githubHost: string;
}

/** The zizmor settings, or why they are invalid. */
export type ParsedSettings = Result.Result<ZizmorSettings, string>;

/**
 * Personas zizmor accepts, from the most to the least findings.
 * @hime5 fu4.audit-workflows.settings.personas
 */
export const PERSONAS: readonly Persona[] = ["auditor", "pedantic", "regular"];

/**
 * Confidence levels a zizmor finding can have, lowest first.
 * @hime5 fu4.audit-workflows.settings.confidences
 */
export const CONFIDENCES: readonly Confidence[] = ["low", "medium", "high"];

/** The zizmor block of the lint settings as a user writes it. */
const RawSettings = Schema.Struct({
  rules: Schema.optionalKey(Schema.Unknown),
  persona: Schema.optionalKey(Schema.Literals(PERSONAS)),
  minSeverity: Schema.optionalKey(Schema.Literals(SEVERITIES)),
  minConfidence: Schema.optionalKey(Schema.Literals(CONFIDENCES)),
  online: Schema.optionalKey(Schema.Unknown),
  githubHost: Schema.optionalKey(Schema.String),
});

/** Checks the zizmor block against its expected shape. */
const decodeSettings = Schema.decodeUnknownResult(RawSettings);

/**
 * Stands in for a missing zizmor block, so the defaults apply and the cache has one key for it.
 * @hime5 fu4.audit-workflows.settings.no-settings
 */
const NO_SETTINGS = {};

/** Fills in the defaults and reads the rule config of the zizmor block. */
const withConfig =
  (known: readonly string[]) =>
  (raw: typeof RawSettings.Type): ParsedSettings =>
    pipe(
      loadConfig(known)(raw.rules),
      Result.map((config) => ({
        config,
        persona: raw.persona ?? "regular",
        minSeverity: Option.fromNullishOr(raw.minSeverity),
        minConfidence: Option.fromNullishOr(raw.minConfidence),
        online: raw.online !== false,
        githubHost: raw.githubHost ?? "github.com",
      })),
    );

/** Reads the zizmor block into settings, or explains why it is invalid. */
const parse =
  (known: readonly string[]) =>
  (raw: object): ParsedSettings =>
    pipe(
      decodeSettings(raw),
      Result.mapError((issue) => `invalid zizmor setting: ${issue.message}`),
      Result.flatMap(withConfig(known)),
    );

/** Reads zizmor settings out of the lint settings. */
export type SettingsOf = (settings: Readonly<Record<string, unknown>>) => ParsedSettings;

/** Reads zizmor settings, remembering the result for each settings object. */
export const settingsOf = (known: readonly string[]): SettingsOf => {
  const cache = new WeakMap<object, ParsedSettings>();
  const cached = (value: object): ParsedSettings => {
    const parsed = parse(known)(value);
    cache.set(value, parsed);
    return parsed;
  };
  return (settings) => {
    const value = pipe(
      Option.fromNullishOr(settings["zizmor"]),
      Option.filter(Predicate.isObject),
      Option.getOrElse(() => NO_SETTINGS),
    );
    return Option.getOrElse(Option.fromNullishOr(cache.get(value)), () => cached(value));
  };
};
