import { Array as Arr, Record as Rec, pipe } from "effect";

import type { Fu4Config, Plugin } from "#/config/index.ts";
import { ZIZMOR_CONCERNS, zizmorPlugin } from "#/presets/audit-workflows/index.ts";
import type { Concern, Confidence, Persona, Severity } from "#/presets/audit-workflows/index.ts";
import { practicesPlugin } from "#/presets/check-practices/index.ts";
import { actionlintPlugin } from "#/presets/check-workflows/index.ts";

/** @hime5 fu4.presets.actionlint-options */
export interface ActionlintOptions {
  readonly "self-hosted-runner"?: { readonly labels?: readonly string[] };
  readonly "config-variables"?: readonly string[] | null;
}

/** @hime5 fu4.presets.zizmor-options */
export interface ZizmorOptions {
  readonly concerns?: readonly Concern[];
  readonly persona?: Persona;
  readonly minSeverity?: Severity;
  readonly minConfidence?: Confidence;
  readonly online?: boolean;
  readonly githubHost?: string;
  readonly rules?: Readonly<Record<string, unknown>>;
}

const enabled =
  (name: string) =>
  (rules: readonly string[]): NonNullable<Fu4Config["rules"]> =>
    Rec.fromEntries(
      pipe(
        rules,
        Arr.map((rule): readonly [string, "error"] => [`${name}/${rule}`, "error"]),
      ),
    );

const presetOf =
  (name: string, plugin: Plugin) =>
  (rules: readonly string[]): Fu4Config => ({
    plugins: Rec.singleton(name, plugin),
    rules: enabled(name)(rules),
  });

/** @hime5 fu4.presets.all-concerns */
const ALL_CONCERNS = Rec.keys(ZIZMOR_CONCERNS);

export const actionlint = (settings: ActionlintOptions = {}): Fu4Config => ({
  ...presetOf("actionlint", actionlintPlugin)(Rec.keys(actionlintPlugin.rules)),
  settings: { actionlint: settings },
});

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

export const practices = (): Fu4Config =>
  presetOf("practices", practicesPlugin)(Rec.keys(practicesPlugin.rules));

/** @hime5 fu4.presets.recommended-options */
export interface RecommendedOptions {
  readonly actionlint?: ActionlintOptions;
  readonly zizmor?: ZizmorOptions;
}

export const recommended = (options: RecommendedOptions = {}): Fu4Config => ({
  extends: [
    actionlint(options.actionlint),
    zizmor({ online: false, ...options.zizmor }),
    practices(),
  ],
});
