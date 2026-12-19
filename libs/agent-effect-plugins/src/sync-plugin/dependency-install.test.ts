import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  readWorkspaceManifest,
  updateWorkspaceManifest,
} from "@r_masseater/node-repo/kestrion/pnpm";
import type { WorkspaceFields } from "@r_masseater/node-repo/kestrion/pnpm";
import { Effect, FileSystem, Option, Path } from "effect";

import { NO_DEPENDENCY_INSTALL } from "#/define-plugin/index.ts";

import { dependencyInstallAt } from "./dependency-install.ts";

/** @hime5 agent-effect-plugins.test.dependency-install.patch-file */
const PATCH_FILE = "config/patches/effect@4.2.1.patch";

/** @hime5 agent-effect-plugins.test.dependency-install.patch */
const PATCH = "--- a/index.js\n+++ b/index.js\n";

/** @hime5 agent-effect-plugins.test.dependency-install.plugin-manifest */
const PLUGIN_MANIFEST = '{ "name": "guard", "private": true }\n';

/** @hime5 agent-effect-plugins.test.dependency-install.root-settings */
const ROOT_SETTINGS: WorkspaceFields = {
  packages: ["plugins/*"],
  registry: "https://registry.example/",
  allowBuilds: { esbuild: true },
  patchedDependencies: { "effect@4.2.1": PATCH_FILE },
  catalog: { effect: "4.2.1" },
};

/** @hime5 agent-effect-plugins.test.dependency-install.carried */
const CARRIED: WorkspaceFields = {
  registry: "https://registry.example/",
  allowBuilds: { esbuild: true },
  patchedDependencies: { "effect@4.2.1": "patches/effect@4.2.1.patch" },
  allowUnusedPatches: true,
};

const repository = Effect.fn(function* repository(project: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "dependency-install-" });
  yield* updateWorkspaceManifest(root, ROOT_SETTINGS);
  yield* fs.makeDirectory(path.dirname(path.join(root, PATCH_FILE)), { recursive: true });
  yield* fs.writeFileString(path.join(root, PATCH_FILE), PATCH);
  yield* fs.makeDirectory(path.join(root, project), { recursive: true });
  yield* fs.writeFileString(path.join(root, project, "package.json"), PLUGIN_MANIFEST);
  return path.join(root, project);
});

const settingsOf = Effect.fn(function* settingsOf(workspace: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "dependency-install-data-" });
  yield* fs.writeFileString(path.join(directory, "pnpm-workspace.yaml"), workspace);
  return yield* readWorkspaceManifest(directory);
});

/** @hime5 agent-effect-plugins.test.dependency-install.carries-settings-and-patches */
const carriesSettingsAndPatches = Effect.gen(function* carriesSettingsAndPatches() {
  const plugin = yield* repository("plugins/guard");
  const install = yield* dependencyInstallAt(plugin);
  const settings = yield* settingsOf(install.workspace);

  expect(settings).toStrictEqual(Option.some(CARRIED));
  expect(install.patches).toStrictEqual([
    { path: "hooks/patches/effect@4.2.1.patch", text: PATCH },
  ]);
});

/** @hime5 agent-effect-plugins.test.dependency-install.ignores-a-project-outside-the-workspace */
const ignoresAProjectOutsideTheWorkspace = Effect.gen(function* ignoresAProjectOutside() {
  const project = yield* repository("tools/guard");
  const install = yield* dependencyInstallAt(project);

  expect(install).toStrictEqual(NO_DEPENDENCY_INSTALL);
});

layer(nodeServices)("dependencyInstallAt", (it) => {
  it.effect(
    "carries the registry, build approvals and patches of the workspace, with the patches it names",
    () => Effect.scoped(carriesSettingsAndPatches),
  );

  it.effect("installs a project outside the workspace with no settings or patches", () =>
    Effect.scoped(ignoresAProjectOutsideTheWorkspace),
  );
});
