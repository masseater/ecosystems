import { Array as Arr, Record as Rec, pipe } from "effect";

import type { Fu4Config, Plugin } from "#/config/index.ts";
import { ZIZMOR_CONCERNS, zizmorPlugin } from "#/presets/audit-workflows/index.ts";
import type { Concern, Confidence, Persona, Severity } from "#/presets/audit-workflows/index.ts";
import { practicesPlugin } from "#/presets/check-practices/index.ts";
import { actionlintPlugin } from "#/presets/check-workflows/index.ts";

/** Settings of the actionlint preset: self-hosted runner labels and known config variables. */
export interface ActionlintOptions {
  readonly "self-hosted-runner"?: { readonly labels?: readonly string[] };
  readonly "config-variables"?: readonly string[] | null;
}

/**
 * Settings of the zizmor preset: which concerns to audit and how strict and online the audit is.
 */
export interface ZizmorOptions {
  readonly concerns?: readonly Concern[];
  readonly persona?: Persona;
  readonly minSeverity?: Severity;
  readonly minConfidence?: Confidence;
  readonly online?: boolean;
  readonly githubHost?: string;
  readonly rules?: Readonly<Record<string, unknown>>;
}

/** Turns every listed rule of a plugin on at error level. */
const enabled =
  (name: string) =>
  (rules: readonly string[]): NonNullable<Fu4Config["rules"]> =>
    Rec.fromEntries(
      pipe(
        rules,
        Arr.map((rule): readonly [string, "error"] => [`${name}/${rule}`, "error"]),
      ),
    );

/** Config that registers a plugin and turns the listed rules of it on. */
const presetOf =
  (name: string, plugin: Plugin) =>
  (rules: readonly string[]): Fu4Config => ({
    plugins: Rec.singleton(name, plugin),
    rules: enabled(name)(rules),
  });

/**
 * Every zizmor concern, audited when the preset is not narrowed.
 * @hime5 fu4.presets.all-concerns
 */
const ALL_CONCERNS = Rec.keys(ZIZMOR_CONCERNS);

/** Preset with every actionlint-compatible workflow check turned on. */
export const actionlint = (settings: ActionlintOptions = {}): Fu4Config => ({
  ...presetOf("actionlint", actionlintPlugin)(Rec.keys(actionlintPlugin.rules)),
  settings: { actionlint: settings },
});

/** Preset with the zizmor security audits of the chosen concerns turned on. */
export const zizmor = ({
  concerns = ALL_CONCERNS,
  ...settings
}: ZizmorOptions = {}): Fu4Config => ({
  ...presetOf(
    "zizmor",
    zizmorPlugin,
  )(
    pipe(
      concerns,
      Arr.flatMap((concern) => ZIZMOR_CONCERNS[concern]),
    ),
  ),
  settings: { zizmor: settings },
});

/** Preset with every workflow practice rule turned on. */
export const practices = (): Fu4Config =>
  presetOf("practices", practicesPlugin)(Rec.keys(practicesPlugin.rules));

/** Preset combining the actionlint, zizmor and practices presets. */
export const recommended = (): Fu4Config => ({ extends: [actionlint(), zizmor(), practices()] });
