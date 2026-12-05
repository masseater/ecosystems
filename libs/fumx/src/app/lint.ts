export { definePlugin, defineRule } from "#/features/check-songs/index.ts";
export { formatDiagnostic as format } from "@masseater.dev/lint-host";
export { lint, lintText } from "./run-lint.ts";
export type { LintInput, TextInput } from "./run-lint.ts";
export type { Read } from "#/features/check-songs/index.ts";
export { lintSection, songPathspecs } from "./section.ts";
export type { PathspecInput } from "./section.ts";
export { LintError } from "#/shared/lib/errors.ts";
export type {
  Diagnostic,
  FumxConfig,
  LintConfig,
  Plugin,
  Report,
  Rule,
  RuleContext,
  RuleEntry,
  RuleOptions,
  Severity,
} from "#/features/check-songs/index.ts";
