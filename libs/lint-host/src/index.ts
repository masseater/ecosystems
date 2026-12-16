export { numberOption, reportedSeverity, settingOf } from "#/rule/index.ts";
export type { NumberOption, RuleEntry, RuleOptions, Setting, Severity } from "#/rule/index.ts";
export { buildAddon } from "#/build-addon/index.ts";
export type { AddonBuild } from "#/build-addon/index.ts";
export { callAddon, exposes, loadAddon } from "#/load-addon/index.ts";
export type { AddonCall, AddonSource, Telemetered } from "#/load-addon/index.ts";
export type { FailWith } from "#/fail.ts";
export { NotUtf8Error } from "#/fail.ts";
export { lintMain, pathspecArgument, runCli, runTool } from "#/run-cli/index.ts";
export type {
  Cli,
  LintCall,
  PathspecRequest,
  Reported,
  SectionSource,
  Tool,
  ToolCall,
  ToolInput,
  ToolParameter,
} from "#/run-cli/index.ts";
export { present } from "#/present.ts";
export { sortByPosition, traceparent } from "#/trace.ts";
export type { Positioned } from "#/trace.ts";
export { appliesTo, layersOf, mergedLayers, mergedRecords } from "#/rule/index.ts";
export type { Layer, Merged, Override } from "#/rule/index.ts";
export { STRING_WORDS, WORD, aligned, fieldsOf, spanText, wordAt, wordsOf } from "#/words.ts";
export { diagnosticDetail, formatDiagnostic, notUtf8 } from "#/diagnostic.ts";
export type { NotUtf8, Reportable } from "#/diagnostic.ts";
export { pathspecsOf, sectionOf } from "#/section.ts";
export type { Ignoring, Pathspecs, SectionRequest } from "#/section.ts";
