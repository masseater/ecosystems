export { blockHook } from "@r_masseater/masseater-utils/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/hook/index.ts";
export type { EventFields, HookEvent, HookInput, ToolEvent } from "#/hook/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/hook/index.ts";
export type {
  AnySpecificOutput,
  CommonOutput,
  ContextAnswer,
  ContextEvent,
  HookOutput,
  HookSpecificOutput,
  SpecificEvent,
} from "#/hook/index.ts";
export type { ToolInput, ToolInputs, ToolName } from "#/hook/index.ts";
export { defineHook } from "#/hook/index.ts";
export { ToolNotListed, runHook, runHookWithServices } from "#/define-hook/index.ts";
export type { AnyHook, Hook, InputOf, OutputOf, Trigger, Triggers } from "#/hook/index.ts";
export {
  DEFAULT_HOOKS_FILE,
  HookOutsidePlugin,
  HooksFileSchema,
  ManifestFieldsSchema,
  PluginManifestSchema,
  definePlugin,
  moduleFiles,
  pluginFiles,
} from "#/define-plugin/index.ts";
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
} from "#/define-plugin/index.ts";
