import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Exit, Schema, pipe } from "effect";

import { defineHook } from "#/claude/index.ts";

import type { PluginFile } from "./plugin-file.ts";
import { definePlugin, moduleFiles, pluginFiles } from "./plugin.ts";

/** @hime5 agent-effect-plugins.test.plugin.root URL of the fixture plugin's directory that hook entries sit under. */
const ROOT = "file:///repo/plugins/guard/";

/** @hime5 agent-effect-plugins.test.plugin.plugin-root Placeholder Claude Code expands to the installed plugin's directory in hook commands. */
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 agent-effect-plugins.test.plugin.guard Fixture hook on tool use events with a tool list, a matcher and a timeout. */
const guard = defineHook({
  entry: `${ROOT}hooks/guard.ts`,
  on: { PreToolUse: { tools: ["Bash", "mcp__x__a.b"] }, PostToolUse: { matcher: "^Read$" } },
  timeout: 10,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.telemetry Fixture Stop hook with its own timeout and a Node flag. */
const telemetry = defineHook({
  entry: `${ROOT}hooks/telemetry.ts`,
  on: { Stop: { timeout: 20 } },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.guard-command Expected hooks.json command entry that runs the guard hook with Node. */
const guardCommand = {
  type: "command",
  command: "node",
  args: [`${PLUGIN_ROOT}/hooks/guard.ts`],
  timeout: 10,
};

const contentsOf = (
  files: readonly PluginFile[],
): Effect.Effect<readonly unknown[], Schema.SchemaError> =>
  Effect.forEach(files, ({ text }) => decodeJson(text), { concurrency: 1 });

/** @hime5 agent-effect-plugins.test.plugin.writes-both-files Checks that a plugin with hooks gets manifests and hooks files for both agents with matchers and commands. */
const writesBothFiles = Effect.gen(function* writesBothFiles() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [guard, telemetry],
    manifest: { license: "MIT" },
  });
  const files = yield* pluginFiles(plugin, { name: "guard", description: "Guards" });
  const [manifest, hooks] = yield* contentsOf(files);

  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toStrictEqual([
    ".claude-plugin/plugin.json",
    "hooks/hooks.json",
    ".antigravity-plugin/plugin.json",
    "hooks.json",
  ]);
  expect(manifest).toStrictEqual({ name: "guard", description: "Guards", license: "MIT" });
  expect(hooks).toStrictEqual({
    hooks: {
      PreToolUse: [{ matcher: String.raw`^(Bash|mcp__x__a\.b)$`, hooks: [guardCommand] }],
      PostToolUse: [{ matcher: "^Read$", hooks: [guardCommand] }],
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "node",
              args: ["--use-env-proxy", `${PLUGIN_ROOT}/hooks/telemetry.ts`],
              timeout: 20,
            },
          ],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.names-another-hooks-file Checks that a custom hooks file path is written and named in the manifest. */
const namesAnotherHooksFile = Effect.gen(function* namesAnotherHooksFile() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [telemetry],
    hooksFile: "related/hooks.json",
  });
  const files = yield* pluginFiles(plugin, { name: "guard" });
  const [manifest] = yield* contentsOf(files);

  expect(manifest).toStrictEqual({ name: "guard", hooks: "./related/hooks.json" });
  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toContain("related/hooks.json");
});

/** @hime5 agent-effect-plugins.test.plugin.writes-only-the-manifest-without-hooks Checks that a plugin with no hooks gets only its manifests. */
const writesOnlyTheManifestWithoutHooks = Effect.gen(function* writesOnlyTheManifest() {
  const files = yield* pluginFiles(definePlugin({ entry: `${ROOT}plugin.ts` }), { name: "guard" });

  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toStrictEqual([".claude-plugin/plugin.json", ".antigravity-plugin/plugin.json"]);
});

/** @hime5 agent-effect-plugins.test.plugin.writes-the-version-it-is-given Checks that a version among the package fields reaches both manifests. */
const writesTheVersionItIsGiven = Effect.gen(function* writesTheVersionItIsGiven() {
  const files = yield* pluginFiles(definePlugin({ entry: `${ROOT}plugin.ts` }), {
    name: "guard",
    version: "1.2.0",
  });
  const [claude, antigravity] = yield* contentsOf(files);

  expect(claude).toStrictEqual({ name: "guard", version: "1.2.0" });
  expect(antigravity).toMatchObject({ name: "guard", version: "1.2.0" });
});

/** @hime5 agent-effect-plugins.test.plugin.refuses-a-hook-outside-the-plugin Checks that a hook whose entry lies outside the plugin directory fails generation. */
const refusesAHookOutsideThePlugin = Effect.gen(function* refusesAHookOutside() {
  const plugin = definePlugin({ entry: "file:///repo/plugins/other/plugin.ts", hooks: [guard] });
  const exit = yield* Effect.exit(pluginFiles(plugin, { name: "other" }));

  expect(Exit.isFailure(exit)).toBe(true);
});

/** @hime5 agent-effect-plugins.test.plugin.reads-a-loaded-module Checks that files made from a module's plugin export equal those made from the plugin itself. */
const readsALoadedModule = Effect.gen(function* readsALoadedModule() {
  const plugin = definePlugin({ entry: `${ROOT}plugin.ts`, hooks: [telemetry] });
  const fromModule = yield* moduleFiles({ plugin, other: 1 }, { name: "guard" });
  const fromPlugin = yield* pluginFiles(plugin, { name: "guard" });

  expect(fromModule).toStrictEqual(fromPlugin);
});

/** @hime5 agent-effect-plugins.test.plugin.session-start Fixture SessionStart hook with a long timeout and a Node flag. */
const sessionStart = defineHook({
  entry: `${ROOT}hooks/session-start.ts`,
  on: { SessionStart: {} },
  timeout: 240,
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.installer Path of the dependency installer script that hook commands go through. */
const INSTALLER = `${PLUGIN_ROOT}/hooks/install-deps.sh`;

/** @hime5 agent-effect-plugins.test.plugin.json-files Count of leading generated files that are JSON and can be parsed. */
const JSON_FILES = 2;

/** @hime5 agent-effect-plugins.test.plugin.installed-guard Expected command entry that runs the guard hook through the installer. */
const installedGuard = {
  type: "command",
  command: "sh",
  args: [INSTALLER, "guard.ts"],
  timeout: 10,
};

/** @hime5 agent-effect-plugins.test.plugin.starts-the-session-hook-through-the-installer Checks that with dependency installation on, the session start hook runs through the installer with its Node flags. */
const startsTheSessionHookThroughTheInstaller = Effect.gen(function* startsThroughInstaller() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [sessionStart],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" });
  const [, hooks] = yield* contentsOf(Arr.take(files, JSON_FILES));

  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toContain("hooks/install-deps.sh");
  expect(hooks).toStrictEqual({
    hooks: {
      SessionStart: [
        {
          hooks: [
            {
              type: "command",
              command: "sh",
              args: [INSTALLER, "session-start.ts", "--use-env-proxy"],
              timeout: 240,
            },
          ],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.adds-an-installer-without-a-session-hook Checks that every hook runs through the installer and a bare installer session hook is added when none exists. */
const addsAnInstallerWithoutASessionHook = Effect.gen(function* addsAnInstaller() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [guard],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" });
  const [, hooks] = yield* contentsOf(Arr.take(files, JSON_FILES));

  expect(hooks).toStrictEqual({
    hooks: {
      SessionStart: [
        { hooks: [{ type: "command", command: "sh", args: [INSTALLER], timeout: 120 }] },
      ],
      PreToolUse: [{ matcher: String.raw`^(Bash|mcp__x__a\.b)$`, hooks: [installedGuard] }],
      PostToolUse: [{ matcher: "^Read$", hooks: [installedGuard] }],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.refuses-a-module-without-a-plugin Checks that a module with no plugin export fails. */
const refusesAModuleWithoutAPlugin = Effect.gen(function* refusesAModuleWithoutAPlugin() {
  const exit = yield* Effect.exit(moduleFiles({ other: {} }, { name: "guard" }));

  expect(Exit.isFailure(exit)).toBe(true);
});

describe("moduleFiles", () => {
  it.effect("writes the files of the module's plugin export", () => readsALoadedModule);

  it.effect("refuses a module without a plugin", () => refusesAModuleWithoutAPlugin);
});

describe("installDependencies", () => {
  it.effect(
    "starts the session hook through the installer",
    () => startsTheSessionHookThroughTheInstaller,
  );

  it.effect(
    "runs every hook through the installer and adds one when no hook starts the session",
    () => addsAnInstallerWithoutASessionHook,
  );
});

describe("pluginFiles", () => {
  it.effect("writes plugin.json and the command hooks of each event", () => writesBothFiles);

  it.effect(
    "names a hooks file other than the default in plugin.json",
    () => namesAnotherHooksFile,
  );

  it.effect(
    "writes only plugin.json for a plugin without hooks",
    () => writesOnlyTheManifestWithoutHooks,
  );

  it.effect("refuses a hook outside the plugin", () => refusesAHookOutsideThePlugin);

  it.effect("writes the version it is given into both manifests", () => writesTheVersionItIsGiven);
});
