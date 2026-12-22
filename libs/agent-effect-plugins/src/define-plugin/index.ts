export { definePlugin, moduleFiles, pluginFiles } from "./plugin.ts";
export { launchedScripts } from "./launched.ts";
export {
  INSTALLED_PATCHES_DIRECTORY,
  INSTALL_PATCHES_DIRECTORY,
  NO_DEPENDENCY_INSTALL,
} from "./install-deps.ts";
export type { DependencyInstall } from "./install-deps.ts";
export type { PluginFile } from "./plugin-file.ts";
export { pluginNameOf, staleFiles } from "./stale.ts";
