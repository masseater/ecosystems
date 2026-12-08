import type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";
import type { Effect, Option } from "effect";

export type { RuleEntry, RuleOptions, Severity } from "@r_masseater/lint-host";

export interface Position {
  readonly line: number;
  readonly column: number;
}

/** @hime5 fu4.config-types.yaml-kind-by-name Shapes a YAML node can take keyed by themselves, so code names the shape it checks rather than spelling it. */
export const YAML_KIND = {
  scalar: "scalar",
  sequence: "sequence",
  mapping: "mapping",
  alias: "alias",
} as const;

/** @hime5 fu4.config-types.yaml-kinds Shapes a YAML node can take, in the order the native parser numbers them. */
export const YAML_KINDS = [
  YAML_KIND.scalar,
  YAML_KIND.sequence,
  YAML_KIND.mapping,
  YAML_KIND.alias,
] as const;

export type YamlKind = (typeof YAML_KINDS)[number];

/** @hime5 fu4.config-types.yaml-styles Ways a YAML scalar can be written, in the order the native parser numbers them. */
export const YAML_STYLES = [
  "plain",
  "single-quoted",
  "double-quoted",
  "literal",
  "folded",
] as const;

export type YamlStyle = (typeof YAML_STYLES)[number];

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

export interface ParseError {
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

export interface Source {
  readonly text: string;
  readonly yaml: YamlNode | undefined;
  readonly syntax: SyntaxNode | undefined;
  readonly errors: readonly ParseError[];
  readonly lines: readonly string[];
  readonly positionOf: (offset: number) => Position;
}

/** @hime5 fu4.config-types.input-kind-by-name Kinds of linted GitHub file keyed by themselves, so code names the kind it handles rather than spelling it. */
export const INPUT_KIND = {
  workflow: "workflow",
  action: "action",
  dependabot: "dependabot",
  "pre-commit": "pre-commit",
} as const;

/** @hime5 fu4.config-types.input-kinds Kinds of GitHub files fu4 lints: workflows, actions, Dependabot and pre-commit configs. */
export const INPUT_KINDS = [
  INPUT_KIND.workflow,
  INPUT_KIND.action,
  INPUT_KIND.dependabot,
  INPUT_KIND["pre-commit"],
] as const;

export type InputKind = (typeof INPUT_KINDS)[number];

/** @hime5 fu4.config-types.script-language-by-name Shell languages that run steps can be parsed as, keyed by themselves so code names the language it parses rather than spelling it. */
export const SCRIPT_LANGUAGE = { bash: "bash", powershell: "powershell" } as const;

export type ScriptLanguage = (typeof SCRIPT_LANGUAGE)[keyof typeof SCRIPT_LANGUAGE];

export interface Report {
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly length?: number;
  readonly detail?: string;
  readonly rule?: string;
}

export interface Project {
  readonly root: string;
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => Option.Option<string>;
  readonly parse: (path: string) => Option.Option<Source>;
}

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

export interface Rule {
  readonly meta: {
    readonly description: string;
    readonly kinds?: readonly InputKind[];
    readonly docs?: string | undefined;
  };
  readonly check: (context: RuleContext) => void | Effect.Effect<void>;
}

export interface Plugin {
  readonly rules: Readonly<Record<string, Rule>>;
}

export interface Override {
  readonly files: readonly string[];
  readonly rules: Readonly<Record<string, RuleEntry>>;
}

export interface Fu4Config {
  readonly extends?: readonly Fu4Config[];
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly overrides?: readonly Override[];
  readonly ignores?: readonly string[];
}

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
