import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Exit, Option, Schema, String as Str, pipe } from "effect";

import { defineHook } from "#/claude/index.ts";

import { NO_DEPENDENCY_INSTALL } from "./install-deps.ts";
import type { DependencyInstall } from "./install-deps.ts";
import type { PluginFile } from "./plugin-file.ts";
import { definePlugin, moduleFiles, pluginFiles } from "./plugin.ts";

/** @hime5 agent-effect-plugins.test.plugin.root */
const ROOT = "file:///repo/plugins/guard/";

/** @hime5 agent-effect-plugins.test.plugin.plugin-root */
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 agent-effect-plugins.test.plugin.guard */
const guard = defineHook({
  entry: `${ROOT}hooks/guard.ts`,
  on: { PreToolUse: { tools: ["Bash", "mcp__x__a.b"] }, PostToolUse: { matcher: "^Read$" } },
  timeout: 10,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.telemetry */
const telemetry = defineHook({
  entry: `${ROOT}hooks/telemetry.ts`,
  on: { Stop: { timeout: 20 } },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.guard-command */
const guardCommand = {
  type: "command",
  command: "node",
  args: ["--process-timeout=9000ms", `${PLUGIN_ROOT}/hooks/guard.ts`],
  timeout: 10,
};

const contentsOf = (
  files: readonly PluginFile[],
): Effect.Effect<readonly unknown[], Schema.SchemaError> =>
  Effect.forEach(files, ({ text }) => decodeJson(text), { concurrency: 1 });

/** @hime5 agent-effect-plugins.test.plugin.writes-both-files */
const writesBothFiles = Effect.gen(function* writesBothFiles() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [guard, telemetry],
    manifest: { license: "MIT" },
  });
  const files = yield* pluginFiles(
    plugin,
    { name: "guard", description: "Guards" },
    NO_DEPENDENCY_INSTALL,
  );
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
      PreToolUse: [{ matcher: String.raw`^(\x42ash|\x6dcp__x__a\.b)$`, hooks: [guardCommand] }],
      PostToolUse: [{ matcher: "^Read$", hooks: [guardCommand] }],
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "node",
              args: [
                "--use-env-proxy",
                "--process-timeout=18000ms",
                `${PLUGIN_ROOT}/hooks/telemetry.ts`,
              ],
              timeout: 20,
            },
          ],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.names-another-hooks-file */
const namesAnotherHooksFile = Effect.gen(function* namesAnotherHooksFile() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [telemetry],
    hooksFile: "related/hooks.json",
  });
  const files = yield* pluginFiles(plugin, { name: "guard" }, NO_DEPENDENCY_INSTALL);
  const [manifest] = yield* contentsOf(files);

  expect(manifest).toStrictEqual({ name: "guard", hooks: "./related/hooks.json" });
  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toContain("related/hooks.json");
});

/** @hime5 agent-effect-plugins.test.plugin.writes-only-the-manifest-without-hooks */
const writesOnlyTheManifestWithoutHooks = Effect.gen(function* writesOnlyTheManifest() {
  const files = yield* pluginFiles(
    definePlugin({ entry: `${ROOT}plugin.ts` }),
    { name: "guard" },
    NO_DEPENDENCY_INSTALL,
  );

  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toStrictEqual([".claude-plugin/plugin.json", ".antigravity-plugin/plugin.json"]);
});

/** @hime5 agent-effect-plugins.test.plugin.writes-the-version-it-is-given */
const writesTheVersionItIsGiven = Effect.gen(function* writesTheVersionItIsGiven() {
  const files = yield* pluginFiles(
    definePlugin({ entry: `${ROOT}plugin.ts` }),
    {
      name: "guard",
      version: "1.2.0",
    },
    NO_DEPENDENCY_INSTALL,
  );
  const [claude, antigravity] = yield* contentsOf(files);

  expect(claude).toStrictEqual({ name: "guard", version: "1.2.0" });
  expect(antigravity).toMatchObject({ name: "guard", version: "1.2.0" });
});

/** @hime5 agent-effect-plugins.test.plugin.refuses-a-hook-outside-the-plugin */
const refusesAHookOutsideThePlugin = Effect.gen(function* refusesAHookOutside() {
  const plugin = definePlugin({ entry: "file:///repo/plugins/other/plugin.ts", hooks: [guard] });
  const exit = yield* Effect.exit(pluginFiles(plugin, { name: "other" }, NO_DEPENDENCY_INSTALL));

  expect(Exit.isFailure(exit)).toBe(true);
});

/** @hime5 agent-effect-plugins.test.plugin.reads-a-loaded-module */
const readsALoadedModule = Effect.gen(function* readsALoadedModule() {
  const plugin = definePlugin({ entry: `${ROOT}plugin.ts`, hooks: [telemetry] });
  const fromModule = yield* moduleFiles(
    { plugin, other: 1 },
    { name: "guard" },
    NO_DEPENDENCY_INSTALL,
  );
  const fromPlugin = yield* pluginFiles(plugin, { name: "guard" }, NO_DEPENDENCY_INSTALL);

  expect(fromModule).toStrictEqual(fromPlugin);
});

/** @hime5 agent-effect-plugins.test.plugin.session-start */
const sessionStart = defineHook({
  entry: `${ROOT}hooks/session-start.ts`,
  on: { SessionStart: {} },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.installer */
const INSTALLER = `${PLUGIN_ROOT}/hooks/install-deps.sh`;

/** @hime5 agent-effect-plugins.test.plugin.json-files */
const JSON_FILES = 2;

/** @hime5 agent-effect-plugins.test.plugin.installed-guard */
const installedGuard = {
  type: "command",
  command: "sh",
  args: [INSTALLER, "guard.ts", "--within=9000"],
  timeout: 10,
};

/** @hime5 agent-effect-plugins.test.plugin.starts-the-session-hook-through-the-installer */
const startsTheSessionHookThroughTheInstaller = Effect.gen(function* startsThroughInstaller() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [sessionStart],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" }, NO_DEPENDENCY_INSTALL);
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
            },
          ],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.adds-an-installer-without-a-session-hook */
const addsAnInstallerWithoutASessionHook = Effect.gen(function* addsAnInstaller() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [guard],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" }, NO_DEPENDENCY_INSTALL);
  const [, hooks] = yield* contentsOf(Arr.take(files, JSON_FILES));

  expect(hooks).toStrictEqual({
    hooks: {
      SessionStart: [{ hooks: [{ type: "command", command: "sh", args: [INSTALLER] }] }],
      PreToolUse: [{ matcher: String.raw`^(\x42ash|\x6dcp__x__a\.b)$`, hooks: [installedGuard] }],
      PostToolUse: [{ matcher: "^Read$", hooks: [installedGuard] }],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.must-run */
const mustRun = defineHook({
  entry: `${ROOT}hooks/must-run.ts`,
  on: { SessionStart: {}, PreToolUse: { tools: ["Bash"] } },
  timeout: 10,
  onFailure: "block",
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.plugin.stops-what-a-failed-hook-guards */
const stopsWhatAFailedHookGuards = Effect.gen(function* stopsWhatAFailedHookGuards() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [mustRun],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" }, NO_DEPENDENCY_INSTALL);
  const [, hooks] = yield* contentsOf(Arr.take(files, JSON_FILES));

  expect(hooks).toStrictEqual({
    hooks: {
      SessionStart: [
        {
          hooks: [
            {
              type: "command",
              command: "sh",
              args: [INSTALLER, "must-run.ts", "--process-timeout=9000ms"],
              timeout: 120,
            },
          ],
        },
      ],
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [
            {
              type: "command",
              command: "sh",
              args: [INSTALLER, "must-run.ts", "--must-run", "--within=9000"],
              timeout: 10,
              onFailure: "block",
            },
          ],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.plugin.install */
const INSTALL: DependencyInstall = {
  workspace: "registry: https://registry.example/\n",
  patches: [{ path: "hooks/patches/effect@4.2.1.patch", text: "--- a/index.js\n" }],
};

/** @hime5 agent-effect-plugins.test.plugin.workspace-heredoc */
const WORKSPACE_HEREDOC = `cat <<'PNPM_WORKSPACE'\n${INSTALL.workspace}PNPM_WORKSPACE\n`;

/** @hime5 agent-effect-plugins.test.plugin.carries-the-workspace-and-patches */
const carriesTheWorkspaceAndPatches = Effect.gen(function* carriesTheWorkspaceAndPatches() {
  const plugin = definePlugin({
    entry: `${ROOT}plugin.ts`,
    hooks: [guard],
    installDependencies: true,
  });
  const files = yield* pluginFiles(plugin, { name: "guard" }, INSTALL);
  const carried = pipe(
    Arr.findFirst(files, ({ path }) => path === "hooks/install-deps.sh"),
    Option.exists(({ text }) => pipe(text, Str.includes(WORKSPACE_HEREDOC))),
  );
  const patches = pipe(
    files,
    Arr.filter(({ path }) => pipe(path, Str.startsWith("hooks/patches/"))),
  );

  expect(carried).toBe(true);
  expect(patches).toStrictEqual(INSTALL.patches);
});

/** @hime5 agent-effect-plugins.test.plugin.leaves-patches-out-without-an-installer */
const leavesPatchesOutWithoutAnInstaller = Effect.gen(function* leavesPatchesOut() {
  const files = yield* pluginFiles(
    definePlugin({ entry: `${ROOT}plugin.ts`, hooks: [guard] }),
    { name: "guard" },
    INSTALL,
  );

  const installer = pipe(
    files,
    Arr.filter(
      ({ path }) =>
        path === "hooks/install-deps.sh" || pipe(path, Str.startsWith("hooks/patches/")),
    ),
  );

  expect(installer).toStrictEqual([]);
});

/** @hime5 agent-effect-plugins.test.plugin.refuses-an-unreadable-matcher */
const refusesAnUnreadableMatcher = Effect.gen(function* refusesAnUnreadableMatcher() {
  const unreadable = { entry: guard.entry, on: { PreToolUse: { matcher: "mcp__x__(a" } } };
  const loaded = { plugin: { entry: `${ROOT}plugin.ts`, hooks: [unreadable] } };
  const exit = yield* Effect.exit(moduleFiles(loaded, { name: "guard" }, NO_DEPENDENCY_INSTALL));

  expect(String(exit)).toContain("a valid regular expression");
});

/** @hime5 agent-effect-plugins.test.plugin.refuses-a-module-without-a-plugin */
const refusesAModuleWithoutAPlugin = Effect.gen(function* refusesAModuleWithoutAPlugin() {
  const exit = yield* Effect.exit(
    moduleFiles({ other: {} }, { name: "guard" }, NO_DEPENDENCY_INSTALL),
  );

  expect(Exit.isFailure(exit)).toBe(true);
});

describe("moduleFiles", () => {
  it.effect("writes the files of the module's plugin export", () => readsALoadedModule);

  it.effect("refuses a module without a plugin", () => refusesAModuleWithoutAPlugin);

  it.effect("refuses a matcher that Claude Code cannot read", () => refusesAnUnreadableMatcher);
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

  it.effect(
    "stops what a hook guards when it cannot start, and leaves installing time at the session start",
    () => stopsWhatAFailedHookGuards,
  );

  it.effect(
    "writes the workspace settings into the installer and ships the patches it names",
    () => carriesTheWorkspaceAndPatches,
  );

  it.effect(
    "ships no installer or patches without installDependencies",
    () => leavesPatchesOutWithoutAnInstaller,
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
