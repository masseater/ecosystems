import type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

import type { Sounding } from "#/analyze-song/index.ts";
import type { Song } from "#/song/index.ts";

export type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

/** A finding a song rule raises, with its message, position and optional detail. */
export interface Report {
  readonly message: string;
  readonly line: number;
  readonly column?: number;
  readonly detail?: string;
}

/**
 * Everything a song rule sees while checking one song: its file, parsed song, analyzed soundings,
 * options and the callback that records findings.
 */
export interface RuleContext {
  readonly filename: string;
  readonly song: Song;
  readonly soundings: readonly Sounding[];
  readonly options: RuleOptions;
  readonly report: (report: Report) => void;
}

/**
 * A check over a song, with a description shown to people and the function that inspects the song.
 */
export interface Rule {
  readonly meta: { readonly description: string };
  readonly check: (context: RuleContext) => void;
}

/** A named bundle of song rules that a lint config can enable. */
export interface Plugin {
  readonly rules: Readonly<Record<string, Rule>>;
}

/**
 * Settings for linting songs: configs it extends, plugins, rule entries and file patterns to skip.
 */
export interface LintConfig {
  readonly extends?: readonly LintConfig[];
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly ignores?: readonly string[];
}

/** Top-level fumx settings read from vite.config.ts, holding the song lint section. */
export interface FumxConfig {
  readonly lint?: LintConfig;
}

/**
 * A finding as printed to the user, with the song file, position, rule name and an active severity.
 */
export interface Diagnostic {
  readonly path: string;
  readonly line: number;
  readonly column?: number;
  readonly rule: string;
  readonly message: string;
  readonly detail?: string;
  readonly severity: Exclude<Severity, "off">;
}
