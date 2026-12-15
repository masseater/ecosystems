export { HooksFileSchema, ManifestFieldsSchema, PluginManifestSchema } from "./manifest.ts";
export type {
  HookGroup,
  HooksFile,
  ManifestFields,
  PluginManifest,
  UserConfigOption,
} from "./manifest.ts";
export { ANTIGRAVITY_HOOKS_FILE, ANTIGRAVITY_MANIFEST_FILE } from "./antigravity-files.ts";
export { DEFAULT_HOOKS_FILE } from "./claude-files.ts";
export { HookOutsidePlugin } from "./errors.ts";
export { definePlugin, moduleFiles, pluginFiles } from "./plugin.ts";
export { launchedScripts } from "./launched.ts";
export type { PluginData } from "./definition.ts";
export type { PluginDefinition } from "./plugin.ts";
export type { PackageFields, PluginFile } from "./plugin-file.ts";
export { pluginNameOf, staleFiles } from "./stale.ts";
export { findPlugins, planPlugin, writePlugin } from "./sync.ts";
export type { PluginSync } from "./sync.ts";
