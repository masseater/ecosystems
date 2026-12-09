import type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";
import type { Effect, Option } from "effect";

export type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

/** @hime5 fu4.config-types.position */
export interface Position {
  readonly line: number;
  readonly column: number;
}

/** @hime5 fu4.config-types.yaml-kind-by-name */
export const YAML_KIND = {
  scalar: "scalar",
  sequence: "sequence",
  mapping: "mapping",
  alias: "alias",
} as const;

/** @hime5 fu4.config-types.yaml-kinds */
export const YAML_KINDS = [
  YAML_KIND.scalar,
  YAML_KIND.sequence,
  YAML_KIND.mapping,
  YAML_KIND.alias,
] as const;

export type YamlKind = (typeof YAML_KINDS)[number];

/** @hime5 fu4.config-types.yaml-style-by-name */
export const YAML_STYLE = {
  plain: "plain",
  singleQuoted: "single-quoted",
  doubleQuoted: "double-quoted",
  literal: "literal",
  folded: "folded",
} as const;

/** @hime5 fu4.config-types.yaml-styles */
export const YAML_STYLES = [
  YAML_STYLE.plain,
  YAML_STYLE.singleQuoted,
  YAML_STYLE.doubleQuoted,
  YAML_STYLE.literal,
  YAML_STYLE.folded,
] as const;

export type YamlStyle = (typeof YAML_STYLES)[number];

/** @hime5 fu4.config-types.yaml-node */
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

/** @hime5 fu4.config-types.syntax-node */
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

/** @hime5 fu4.config-types.parse-error */
export interface ParseError {
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/** @hime5 fu4.config-types.source */
export interface Source {
  readonly text: string;
  readonly yaml: YamlNode | undefined;
  readonly syntax: SyntaxNode | undefined;
  readonly errors: readonly ParseError[];
  readonly lines: readonly string[];
  readonly positionOf: (offset: number) => Position;
}

/** @hime5 fu4.config-types.input-kind-by-name */
export const INPUT_KIND = {
  workflow: "workflow",
  action: "action",
  dependabot: "dependabot",
  "pre-commit": "pre-commit",
} as const;

/** @hime5 fu4.config-types.input-kinds */
export const INPUT_KINDS = [
  INPUT_KIND.workflow,
  INPUT_KIND.action,
  INPUT_KIND.dependabot,
  INPUT_KIND["pre-commit"],
] as const;

export type InputKind = (typeof INPUT_KINDS)[number];

/** @hime5 fu4.config-types.script-language-by-name */
export const SCRIPT_LANGUAGE = { bash: "bash", powershell: "powershell" } as const;

export type ScriptLanguage = (typeof SCRIPT_LANGUAGE)[keyof typeof SCRIPT_LANGUAGE];

/** @hime5 fu4.config-types.report */
export interface Report {
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly length?: number;
  readonly detail?: string;
  readonly rule?: string;
}

/** @hime5 fu4.config-types.project */
export interface Project {
  readonly root: string;
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => Option.Option<string>;
  readonly parse: (path: string) => Option.Option<Source>;
}

/** @hime5 fu4.config-types.rule-context */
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

/** @hime5 fu4.config-types.rule */
export interface Rule {
  readonly meta: {
    readonly description: string;
    readonly kinds?: readonly InputKind[];
    readonly docs?: string | undefined;
  };
  readonly check: (context: RuleContext) => void | Effect.Effect<void>;
}

/** @hime5 fu4.config-types.plugin */
export interface Plugin {
  readonly rules: Readonly<Record<string, Rule>>;
}

/** @hime5 fu4.config-types.override */
export interface Override {
  readonly files: readonly string[];
  readonly rules: Readonly<Record<string, RuleEntry>>;
}

/** @hime5 fu4.config-types.fu4-config */
export interface Fu4Config {
  readonly extends?: readonly Fu4Config[];
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly overrides?: readonly Override[];
  readonly ignores?: readonly string[];
}

/** @hime5 fu4.config-types.diagnostic */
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
