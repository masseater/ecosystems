import { Option, Predicate, Result, Schema, pipe } from "effect";

import type { Config } from "#/presets/audit-workflows/config-model.ts";
import { PERSONAS, SEVERITIES, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, Persona, Severity } from "#/presets/audit-workflows/finding-model.ts";

import { loadConfig } from "./config-decode.ts";

/** @hime5 fu4.audit-workflows.settings.zizmor-settings */
export interface ZizmorSettings {
  readonly config: Config;
  readonly persona: Persona;
  readonly minSeverity: Option.Option<Severity>;
  readonly minConfidence: Option.Option<Confidence>;
  readonly online: boolean;
  readonly githubHost: string;
}

/** @hime5 fu4.audit-workflows.settings.parsed-settings */
export type ParsedSettings = Result.Result<ZizmorSettings, string>;

/** @hime5 fu4.audit-workflows.settings.confidences */
export const CONFIDENCES: readonly Confidence[] = [SEVERITY.low, SEVERITY.medium, SEVERITY.high];

/** @hime5 fu4.audit-workflows.settings.raw-settings */
const RawSettings = Schema.Struct({
  rules: Schema.optionalKey(Schema.Unknown),
  persona: Schema.optionalKey(Schema.Literals(PERSONAS)),
  minSeverity: Schema.optionalKey(Schema.Literals(SEVERITIES)),
  minConfidence: Schema.optionalKey(Schema.Literals(CONFIDENCES)),
  online: Schema.optionalKey(Schema.Unknown),
  githubHost: Schema.optionalKey(Schema.String),
});

const decodeSettings = Schema.decodeUnknownResult(RawSettings);

/** @hime5 fu4.audit-workflows.settings.no-settings */
const NO_SETTINGS = {};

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

const parse =
  (known: readonly string[]) =>
  (raw: object): ParsedSettings =>
    pipe(
      decodeSettings(raw),
      Result.mapError((issue) => `invalid zizmor setting: ${issue.message}`),
      Result.flatMap(withConfig(known)),
    );

/** @hime5 fu4.audit-workflows.settings.settings-of */
export type SettingsOf = (settings: Readonly<Record<string, unknown>>) => ParsedSettings;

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
