import type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";
import type { Effect, Option } from "effect";

export type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

/** One-based line and column in a source file. */
export interface Position {
  readonly line: number;
  readonly column: number;
}

/**
 * Shapes a YAML node can take keyed by themselves, so code names the shape it checks rather than
 * spelling it.
 * @hime5 fu4.config-types.yaml-kind-by-name
 */
export const YAML_KIND = {
  scalar: "scalar",
  sequence: "sequence",
  mapping: "mapping",
  alias: "alias",
} as const;

/**
 * Shapes a YAML node can take, in the order the native parser numbers them.
 * @hime5 fu4.config-types.yaml-kinds
 */
export const YAML_KINDS = [
  YAML_KIND.scalar,
  YAML_KIND.sequence,
  YAML_KIND.mapping,
  YAML_KIND.alias,
] as const;

/** Shape of one YAML node. */
export type YamlKind = (typeof YAML_KINDS)[number];

/**
 * Ways a YAML scalar can be written, in the order the native parser numbers them.
 * @hime5 fu4.config-types.yaml-styles
 */
export const YAML_STYLES = [
  "plain",
  "single-quoted",
  "double-quoted",
  "literal",
  "folded",
] as const;

/** How one YAML scalar is written. */
export type YamlStyle = (typeof YAML_STYLES)[number];

/** A node of the YAML data tree with its tag, value, style and position. */
export interface YamlNode {
  readonly id: number;
  readonly kind: YamlKind;
  readonly tag: string;
  readonly value: string;
  readonly style: YamlStyle;
  readonly line: number;
  readonly column: number;
  readonly children: readonly YamlNode[];
}

/** A node of the tree-sitter concrete syntax tree with its offsets, fields and text. */
export interface SyntaxNode {
  readonly id: number;
  readonly type: string;
  readonly named: boolean;
  readonly isError: boolean;
  readonly isMissing: boolean;
  readonly isExtra: boolean;
  readonly start: number;
  readonly end: number;
  readonly field: string | undefined;
  readonly parent: SyntaxNode | undefined;
  readonly children: readonly SyntaxNode[];
  readonly namedChildren: readonly SyntaxNode[];
  readonly text: string;
}

/** A problem the YAML parser found, with where it was found. */
export interface ParseError {
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/**
 * A file read for linting: its text, both parsed trees, parse errors and an offset-to-position
 * lookup.
 */
export interface Source {
  readonly text: string;
  readonly yaml: YamlNode | undefined;
  readonly syntax: SyntaxNode | undefined;
  readonly errors: readonly ParseError[];
  readonly lines: readonly string[];
  readonly positionOf: (offset: number) => Position;
}

/**
 * Kinds of linted GitHub file keyed by themselves, so code names the kind it handles rather than spelling it.
 * @hime5 fu4.config-types.input-kind-by-name
 */
export const INPUT_KIND = {
  workflow: "workflow",
  action: "action",
  dependabot: "dependabot",
  "pre-commit": "pre-commit",
} as const;

/**
 * Kinds of GitHub files fu4 lints: workflows, actions, Dependabot and pre-commit configs.
 * @hime5 fu4.config-types.input-kinds
 */
export const INPUT_KINDS = [
  INPUT_KIND.workflow,
  INPUT_KIND.action,
  INPUT_KIND.dependabot,
  INPUT_KIND["pre-commit"],
] as const;

/** Which kind of GitHub file is being linted. */
export type InputKind = (typeof INPUT_KINDS)[number];

/**
 * Shell languages that run steps can be parsed as, keyed by themselves so code names the language
 * it parses rather than spelling it.
 * @hime5 fu4.config-types.script-language-by-name
 */
export const SCRIPT_LANGUAGE = { bash: "bash", powershell: "powershell" } as const;

/** Shell language one run step is parsed as. */
export type ScriptLanguage = (typeof SCRIPT_LANGUAGE)[keyof typeof SCRIPT_LANGUAGE];

/** A finding a rule raises, with its message, position and optional detail. */
export interface Report {
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly length?: number;
  readonly detail?: string;
  readonly rule?: string;
}

/**
 * The repository being linted, readable and parseable by path for rules that look at other files.
 */
export interface Project {
  readonly root: string;
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => Option.Option<string>;
  readonly parse: (path: string) => Option.Option<Source>;
}

/**
 * What a rule receives while checking one file: the file, its kind, options, settings, project and
 * a report callback.
 */
export interface RuleContext {
  readonly filename: string;
  readonly kind: InputKind;
  readonly source: Source;
  readonly options: RuleOptions;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly project: Project;
  readonly parseScript: (language: ScriptLanguage, text: string) => Source;
  readonly report: (report: Report) => void;
}

/** A lint check with its description, the input kinds it applies to and its check function. */
export interface Rule {
  readonly meta: {
    readonly description: string;
    readonly kinds?: readonly InputKind[];
    readonly docs?: string | undefined;
  };
  readonly check: (context: RuleContext) => void | Effect.Effect<void>;
}

/** A named collection of rules a config can load. */
export interface Plugin {
  readonly rules: Readonly<Record<string, Rule>>;
}

/** Rule settings applied only to files matching the given patterns. */
export interface Override {
  readonly files: readonly string[];
  readonly rules: Readonly<Record<string, RuleEntry>>;
}

/**
 * A fu4 configuration: presets it extends, plugins, rules, settings, overrides and ignored paths.
 */
export interface Fu4Config {
  readonly extends?: readonly Fu4Config[];
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly overrides?: readonly Override[];
  readonly ignores?: readonly string[];
}

/** A finding as printed, with its file, rule, message and effective severity. */
export interface Diagnostic {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly length?: number;
  readonly rule: string;
  readonly message: string;
  readonly detail?: string;
  readonly severity: Exclude<Severity, "off">;
}
