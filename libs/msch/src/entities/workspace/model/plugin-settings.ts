import { Array as Arr, Effect, pipe } from "effect";

import { pluginWorkspaces } from "./structure-members.ts";
import { workspaceProjects } from "./workspace-projects.ts";
import type { WorkspaceProject } from "./workspace-projects.ts";

interface PluginSettings {
  readonly plugins: readonly string[];
  readonly sourcePlugins: readonly string[];
}

const publishedDirectories = (projects: readonly WorkspaceProject[]): readonly string[] =>
  pipe(
    projects,
    Arr.filter(({ published }) => published),
    Arr.map(({ directory }) => directory),
  );

export const pluginSettingsIn = Effect.fn("pluginSettingsIn")(function* pluginSettingsIn(
  root: string,
  directories: readonly string[],
) {
  const plugins = yield* pluginWorkspaces(root, directories);
  const projects = yield* workspaceProjects(root);
  const settings: PluginSettings = {
    plugins,
    sourcePlugins: Arr.difference(plugins, publishedDirectories(projects)),
  };
  return settings;
});
