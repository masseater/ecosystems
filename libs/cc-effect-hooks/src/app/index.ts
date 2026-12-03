export { blockHook } from "@r_masseater/masseater-utils/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/entities/hook-input/index.ts";
export type { EventFields, HookEvent, HookInput, ToolEvent } from "#/entities/hook-input/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/entities/hook-output/index.ts";
export type {
  AnySpecificOutput,
  CommonOutput,
  ContextAnswer,
  ContextEvent,
  HookOutput,
  HookSpecificOutput,
  SpecificEvent,
} from "#/entities/hook-output/index.ts";
export type { ToolInput, ToolInputs, ToolName } from "#/entities/tool-input/index.ts";
export { defineHook, runHook, runHookWithServices } from "#/features/define-hook/index.ts";
export type {
  AnyHook,
  Hook,
  InputOf,
  OutputOf,
  Trigger,
  Triggers,
} from "#/features/define-hook/index.ts";
export {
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
