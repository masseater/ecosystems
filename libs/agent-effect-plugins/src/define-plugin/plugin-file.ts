/** @hime5 agent-effect-plugins.plugin-file.plugin-file */
export type PluginFile = Readonly<{ path: string; text: string }>;

/** @hime5 agent-effect-plugins.plugin-file.package-fields */
export type PackageFields = Readonly<{ name: string; description?: string; version?: string }>;
