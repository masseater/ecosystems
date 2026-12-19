import { Effect, Option, Schema, pipe } from "effect";

import type { AnyHook } from "#/claude/index.ts";

import { antigravityFiles } from "./antigravity-files.ts";
import { claudeFiles } from "./claude-files.ts";
import { PluginModuleSchema } from "./definition.ts";
import type { PluginData } from "./definition.ts";
import { INSTALL_DEPS_FILE, installDepsScript } from "./install-deps.ts";
import type { DependencyInstall } from "./install-deps.ts";
import type { ManifestFields } from "./manifest.ts";
import type { PackageFields, PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.plugin.plugin-definition */
export type PluginDefinition = Readonly<{
  entry: string;
  hooks?: readonly AnyHook[];
  hooksFile?: string;
  modules?: readonly string[];
  installDependencies?: boolean;
  manifest?: ManifestFields;
}>;

export const definePlugin = (plugin: PluginDefinition): PluginDefinition => plugin;

const installerOf = (plugin: PluginData, install: DependencyInstall): readonly PluginFile[] =>
  pipe(
    Option.liftPredicate(plugin.installDependencies === true, Boolean),
    Option.map((): readonly PluginFile[] => [
      { path: INSTALL_DEPS_FILE, text: installDepsScript(install.workspace) },
      ...install.patches,
    ]),
    Option.getOrElse((): readonly PluginFile[] => []),
  );

export const pluginFiles = Effect.fn(function* pluginFiles(
  plugin: PluginData,
  fields: PackageFields,
  install: DependencyInstall,
) {
  const claude = yield* claudeFiles(plugin, fields);
  const antigravity = yield* antigravityFiles(plugin, fields);
  return [...claude, ...antigravity, ...installerOf(plugin, install)];
});

const decodeModule = Schema.decodeUnknownEffect(PluginModuleSchema);

export const moduleFiles = Effect.fn(function* moduleFiles(
  loaded: unknown,
  fields: PackageFields,
  install: DependencyInstall,
) {
  const plugin = yield* decodeModule(loaded);
  return yield* pluginFiles(plugin.plugin, fields, install);
});
