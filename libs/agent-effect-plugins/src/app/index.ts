export { blockHook } from "@r_masseater/masseater-utils/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/entities/claude/index.ts";
export type { EventFields, HookEvent, HookInput, ToolEvent } from "#/entities/claude/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/entities/claude/index.ts";
export type {
  AnySpecificOutput,
  CommonOutput,
  ContextAnswer,
  ContextEvent,
  HookOutput,
  HookSpecificOutput,
  SpecificEvent,
} from "#/entities/claude/index.ts";
export type { ToolInput, ToolInputs, ToolName } from "#/entities/claude/index.ts";
export { defineHook } from "#/entities/claude/index.ts";
export {
  ToolNotListed,
  handleHook,
  runHook,
  runHookWithServices,
} from "#/features/define-hook/index.ts";
export type {
  AnyHook,
  Hook,
  InputOf,
  OutputOf,
  Trigger,
  Triggers,
} from "#/entities/claude/index.ts";
export {
  ANTIGRAVITY_HOOKS_FILE,
  ANTIGRAVITY_MANIFEST_FILE,
  DEFAULT_HOOKS_FILE,
  HookOutsidePlugin,
  HooksFileSchema,
  ManifestFieldsSchema,
  PluginManifestSchema,
  definePlugin,
  moduleFiles,
  pluginFiles,
} from "#/features/define-plugin/index.ts";
export type {
  HookGroup,
  HooksFile,
  ManifestFields,
  PackageFields,
  PluginData,
  PluginDefinition,
  PluginFile,
  PluginManifest,
  UserConfigOption,
} from "#/features/define-plugin/index.ts";
export { pluginNameOf, staleFiles } from "#/features/define-plugin/index.ts";
