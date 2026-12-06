export { HooksFileSchema, ManifestFieldsSchema, PluginManifestSchema } from "./model/manifest.ts";
export type {
  HookGroup,
  HooksFile,
  ManifestFields,
  PluginManifest,
  UserConfigOption,
} from "./model/manifest.ts";
export { ANTIGRAVITY_HOOKS_FILE, ANTIGRAVITY_MANIFEST_FILE } from "./model/antigravity-files.ts";
export { DEFAULT_HOOKS_FILE } from "./model/claude-files.ts";
export { HookOutsidePlugin } from "./model/errors.ts";
export { definePlugin, moduleFiles, pluginFiles } from "./model/plugin.ts";
export type { PluginData } from "./model/definition.ts";
export type { PluginDefinition } from "./model/plugin.ts";
export type { PackageFields, PluginFile } from "./model/plugin-file.ts";
export { pluginNameOf, staleFiles } from "./model/stale.ts";
export { findPlugins, planPlugin, writePlugin } from "./model/sync.ts";
export type { PluginSync } from "./model/sync.ts";
