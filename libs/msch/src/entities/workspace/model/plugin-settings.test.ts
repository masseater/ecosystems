import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vite-plus/test";

import { gitRepositoryWith, fixtureLayer } from "#/shared/lib/repository.test.support.ts";

import { pluginSettingsIn } from "./plugin-settings.ts";

const WORKSPACE = "packages:\n  - libs/*\n";

const listsPluginsInstalledFromSource = Effect.gen(function* listsPluginsInstalledFromSource() {
  const root = yield* gitRepositoryWith({
    "pnpm-workspace.yaml": WORKSPACE,
    "libs/local/package.json": `{ "name": "local", "private": true }`,
    "libs/local/.claude-plugin/plugin.json": `{ "name": "local" }`,
    "libs/published/package.json": `{ "name": "published" }`,
    "libs/published/.claude-plugin/plugin.json": `{ "name": "published" }`,
    "libs/tool/package.json": `{ "name": "tool" }`,
  });
  const settings = yield* pluginSettingsIn(root, ["libs/local", "libs/published", "libs/tool"]);
  expect(settings).toStrictEqual({
    plugins: ["libs/local", "libs/published"],
    sourcePlugins: ["libs/local"],
  });
});

layer(fixtureLayer)("plugin settings", (it) => {
  it.effect(
    "lists the plugins Claude Code installs from the repository apart from the ones it installs from npm, whose published manifest resolves catalog versions",
    () => listsPluginsInstalledFromSource,
  );
});
