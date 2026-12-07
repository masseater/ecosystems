import { Effect, Option, Schema, pipe } from "effect";

import type { AnyHook } from "#/claude/index.ts";

import { antigravityFiles } from "./antigravity-files.ts";
import { claudeFiles } from "./claude-files.ts";
import { PluginModuleSchema } from "./definition.ts";
import type { PluginData } from "./definition.ts";
import { INSTALL_DEPS_FILE, INSTALL_DEPS_SCRIPT } from "./install-deps.ts";
import type { ManifestFields } from "./manifest.ts";
import type { PackageFields, PluginFile } from "./plugin-file.ts";

/**
 * What an author declares for a plugin: its entry, hooks, modules, dependency installation and
 * extra manifest metadata.
 */
export type PluginDefinition = Readonly<{
  entry: string;
  hooks?: readonly AnyHook[];
  hooksFile?: string;
  modules?: readonly string[];
  installDependencies?: boolean;
  manifest?: ManifestFields;
}>;

/** Identity helper that gives a plugin definition its type checking in the plugin.ts file. */
export const definePlugin = (plugin: PluginDefinition): PluginDefinition => plugin;

/**
 * Dependency install script file, emitted only when the plugin asks for dependency installation.
 */
const installerOf = (plugin: PluginData): readonly PluginFile[] =>
  pipe(
    Option.liftPredicate(plugin.installDependencies === true, Boolean),
    Option.map((): PluginFile => ({ path: INSTALL_DEPS_FILE, text: INSTALL_DEPS_SCRIPT })),
    Option.toArray,
  );

/** Renders every generated file of a plugin for both Claude Code and Antigravity. */
export const pluginFiles = Effect.fn("pluginFiles")(function* pluginFiles(
  plugin: PluginData,
  fields: PackageFields,
) {
  const claude = yield* claudeFiles(plugin, fields);
  const antigravity = yield* antigravityFiles(plugin, fields);
  return [...claude, ...antigravity, ...installerOf(plugin)];
});

/** Validates an imported plugin.ts module and reads the plugin it exports. */
const decodeModule = Schema.decodeUnknownEffect(PluginModuleSchema);

/** Renders the generated files from a dynamically imported plugin definition module. */
export const moduleFiles = Effect.fn("moduleFiles")(function* moduleFiles(
  loaded: unknown,
  fields: PackageFields,
) {
  const plugin = yield* decodeModule(loaded);
  return yield* pluginFiles(plugin.plugin, fields);
});
