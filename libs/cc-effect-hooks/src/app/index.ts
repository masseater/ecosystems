export { blockHook } from "@r_masseater/masseater-utils/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/entities/hook/index.ts";
export type { EventFields, HookEvent, HookInput, ToolEvent } from "#/entities/hook/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/entities/hook/index.ts";
export type {
  AnySpecificOutput,
  CommonOutput,
  ContextAnswer,
  ContextEvent,
  HookOutput,
  HookSpecificOutput,
  SpecificEvent,
} from "#/entities/hook/index.ts";
export type { ToolInput, ToolInputs, ToolName } from "#/entities/hook/index.ts";
export { defineHook } from "#/entities/hook/index.ts";
export { ToolNotListed, runHook, runHookWithServices } from "#/features/define-hook/index.ts";
export type { AnyHook, Hook, InputOf, OutputOf, Trigger, Triggers } from "#/entities/hook/index.ts";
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
