/** Generated file of a plugin: its path relative to the plugin directory and its full text. */
export type PluginFile = Readonly<{ path: string; text: string }>;

/**
 * Name and optional summary taken from the package manifest and written into generated plugin
 * manifests.
 */
export type PackageFields = Readonly<{ name: string; description?: string }>;
