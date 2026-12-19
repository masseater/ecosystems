export { blockHook } from "@r_masseater/node-repo/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/claude/index.ts";
export type { EventFields, HookEvent, HookInput, ToolEvent } from "#/claude/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/claude/index.ts";
export type {
  AnySpecificOutput,
  CommonOutput,
  ContextAnswer,
  ContextEvent,
  HookOutput,
  HookSpecificOutput,
  SpecificEvent,
} from "#/claude/index.ts";
export type { ToolInput, ToolInputs, ToolName } from "#/claude/index.ts";
export { defineHook } from "#/claude/index.ts";
export { ToolNotListed, handleHook, runHook, runHookWithServices } from "#/define-hook/index.ts";
export type { AnyHook, Hook, InputOf, OutputOf, Trigger, Triggers } from "#/claude/index.ts";
export {
  ANTIGRAVITY_HOOKS_FILE,
  ANTIGRAVITY_MANIFEST_FILE,
  DEFAULT_HOOKS_FILE,
  HookOutsidePlugin,
  HooksFileSchema,
  ManifestFieldsSchema,
  PluginManifestSchema,
  definePlugin,
  launchedScripts,
  moduleFiles,
  pluginFiles,
} from "#/define-plugin/index.ts";
export type {
  DependencyInstall,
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
export { pluginNameOf, staleFiles } from "#/define-plugin/index.ts";
