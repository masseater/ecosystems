export { reportedSeverity, settingOf } from "#/entities/rule/index.ts";
export type { RuleEntry, RuleOptions, Setting, Severity } from "#/entities/rule/index.ts";
export { buildAddon } from "#/features/build-addon/index.ts";
export type { AddonBuild } from "#/features/build-addon/index.ts";
export { callAddon, exposes, loadAddon } from "#/features/load-addon/index.ts";
export type { AddonCall, AddonSource, Telemetered } from "#/features/load-addon/index.ts";
export type { FailWith } from "#/shared/lib/fail.ts";
export { NotUtf8Error } from "#/shared/lib/fail.ts";
export { lintMain, pathspecArgument, runCli, runTool } from "#/features/run-cli/index.ts";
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
} from "#/features/run-cli/index.ts";
export { present } from "#/shared/lib/present.ts";
export { sortByPosition, traceparent } from "#/shared/lib/trace.ts";
export type { Positioned } from "#/shared/lib/trace.ts";
export { layersOf, mergedLayers, mergedRecords } from "#/entities/rule/index.ts";
export type { Layer, Merged } from "#/entities/rule/index.ts";
export {
  STRING_WORDS,
  WORD,
  aligned,
  fieldsOf,
  spanText,
  wordAt,
  wordsOf,
} from "#/shared/lib/words.ts";
export { diagnosticDetail, formatDiagnostic, notUtf8 } from "#/shared/lib/diagnostic.ts";
export type { NotUtf8, Reportable } from "#/shared/lib/diagnostic.ts";
export { pathspecsOf, sectionOf } from "#/shared/lib/section.ts";
export type { Ignoring, Pathspecs, SectionRequest } from "#/shared/lib/section.ts";
