/** @stability experimental */
export {
  CONFIG_FILES,
  ViteConfigError,
  findViteConfigFile,
  hasTask,
  resolvedViteConfig,
  resolvedViteConfigEffect,
  resolvedViteConfigIn,
} from "#/resolved-vite-config.ts";
export type { ResolvedViteConfig, TaskGraph } from "#/resolved-vite-config.ts";
export { bundleErrorDetail } from "#/describe-bundle-error/index.ts";
