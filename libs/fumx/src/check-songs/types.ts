import type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

import type { Sounding } from "#/analyze-song/index.ts";
import type { Song } from "#/song/index.ts";

export type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

/** @hime5 fumx.types.report */
export interface Report {
  readonly message: string;
  readonly line: number;
  readonly column?: number;
  readonly detail?: string;
}

/** @hime5 fumx.types.rule-context */
export interface RuleContext {
  readonly filename: string;
  readonly song: Song;
  readonly soundings: readonly Sounding[];
  readonly options: RuleOptions;
  readonly report: (report: Report) => void;
}

/** @hime5 fumx.types.rule */
export interface Rule {
  readonly meta: { readonly description: string };
  readonly check: (context: RuleContext) => void;
}

/** @hime5 fumx.types.plugin */
export interface Plugin {
  readonly rules: Readonly<Record<string, Rule>>;
}

/** @hime5 fumx.types.lint-config */
export interface LintConfig {
  readonly extends?: readonly LintConfig[];
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly ignores?: readonly string[];
}

/** @hime5 fumx.types.fumx-config */
export interface FumxConfig {
  readonly lint?: LintConfig;
}

/** @hime5 fumx.types.diagnostic */
export interface Diagnostic {
  readonly path: string;
  readonly line: number;
  readonly column?: number;
  readonly rule: string;
  readonly message: string;
  readonly detail?: string;
  readonly severity: Exclude<Severity, "off">;
}
