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
export {
  INSTALLED_PATCHES_DIRECTORY,
  INSTALL_DEPS_FILE,
  INSTALL_PATCHES_DIRECTORY,
  NO_DEPENDENCY_INSTALL,
} from "./install-deps.ts";
export type { DependencyInstall } from "./install-deps.ts";
export type { PluginDefinition } from "./plugin.ts";
export type { PackageFields, PluginFile } from "./plugin-file.ts";
export { pluginNameOf, staleFiles } from "./stale.ts";
