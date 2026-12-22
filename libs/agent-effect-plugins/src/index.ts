export { blockHook } from "@r_masseater/node-repo/plugin-kit";

export { HookInputs, PermissionUpdate } from "#/claude/index.ts";
export { HookOutputSchema, addContext, allow, deny } from "#/claude/index.ts";
export { defineHook } from "#/claude/index.ts";
export { ToolNotListed, handleHook, runHook, runHookWithServices } from "#/define-hook/index.ts";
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
export { pluginNameOf, staleFiles } from "#/define-plugin/index.ts";
