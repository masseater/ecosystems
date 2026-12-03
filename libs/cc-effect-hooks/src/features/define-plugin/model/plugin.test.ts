import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Exit, Schema, pipe } from "effect";

import { defineHook } from "#/features/define-hook/index.ts";

import { definePlugin, moduleFiles, pluginFiles } from "./plugin.ts";
import type { PluginFile } from "./plugin.ts";

const ROOT = "file:///repo/plugins/guard/";
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const guard = defineHook({
  entry: `${ROOT}hooks/guard.ts`,
  on: { PreToolUse: { tools: ["Bash", "mcp__x__a.b"] }, PostToolUse: { matcher: "^Read$" } },
  timeout: 10,
  run: () => Effect.succeed({}),
});

const telemetry = defineHook({
  entry: `${ROOT}hooks/telemetry.ts`,
  on: { Stop: { timeout: 20 } },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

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
  ).toStrictEqual([".claude-plugin/plugin.json", "hooks/hooks.json"]);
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

const writesOnlyTheManifestWithoutHooks = Effect.gen(function* writesOnlyTheManifest() {
  const files = yield* pluginFiles(definePlugin({ entry: `${ROOT}plugin.ts` }), { name: "guard" });

  expect(
    pipe(
      files,
      Arr.map(({ path }) => path),
    ),
  ).toStrictEqual([".claude-plugin/plugin.json"]);
});

const refusesAHookOutsideThePlugin = Effect.gen(function* refusesAHookOutside() {
  const plugin = definePlugin({ entry: "file:///repo/plugins/other/plugin.ts", hooks: [guard] });
  const exit = yield* Effect.exit(pluginFiles(plugin, { name: "other" }));

  expect(Exit.isFailure(exit)).toBe(true);
});

const readsALoadedModule = Effect.gen(function* readsALoadedModule() {
  const plugin = definePlugin({ entry: `${ROOT}plugin.ts`, hooks: [telemetry] });
  const fromModule = yield* moduleFiles({ default: plugin, other: 1 }, { name: "guard" });
  const fromPlugin = yield* pluginFiles(plugin, { name: "guard" });

  expect(fromModule).toStrictEqual(fromPlugin);
});

const refusesAModuleWithoutAPlugin = Effect.gen(function* refusesAModuleWithoutAPlugin() {
  const exit = yield* Effect.exit(moduleFiles({ plugin: {} }, { name: "guard" }));

  expect(Exit.isFailure(exit)).toBe(true);
});

describe("moduleFiles", () => {
  it.effect("writes the files of the module's default export", () => readsALoadedModule);

  it.effect("refuses a module without a plugin", () => refusesAModuleWithoutAPlugin);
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
});
