import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { defineHook } from "#/claude/index.ts";

import { antigravityFiles } from "./antigravity-files.ts";
import { claudeFiles } from "./claude-files.ts";
import type { PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.test.antigravity-files.root File URL of the sample plugin directory that hook entries are placed under. */
const ROOT = "file:///repo/plugins/guard/";

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const contentsOf = (
  files: readonly PluginFile[],
): Effect.Effect<readonly unknown[], Schema.SchemaError> =>
  Effect.forEach(files, ({ text }) => decodeJson(text), { concurrency: 1 });

/** @hime5 agent-effect-plugins.test.antigravity-files.guard Sample hook on tool use events with both a tool list and a matcher, used to check tool name translation. */
const guard = defineHook({
  entry: `${ROOT}hooks/guard.ts`,
  on: { PreToolUse: { tools: ["Bash", "mcp__x__a.b"] }, PostToolUse: { matcher: "^Read$" } },
  timeout: 10,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.telemetry Sample stop hook with Node flags and its own timeout. */
const telemetry = defineHook({
  entry: `${ROOT}hooks/telemetry.ts`,
  on: { Stop: { timeout: 20 } },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.writes-antigravity-files Checks that the Antigravity manifest and hook settings come from the same hooks, with tool names and matchers translated. */
const writesAntigravityFiles = Effect.gen(function* writesAntigravityFiles() {
  const files = yield* antigravityFiles(
    { entry: `${ROOT}plugin.ts`, hooks: [guard, telemetry], manifest: { license: "MIT" } },
    { name: "guard", description: "Guards" },
  );
  const [antigravityManifest, antigravityHooks] = yield* contentsOf(files);

  expect(antigravityManifest).toStrictEqual({
    $schema: "https://antigravity.google/schemas/v1/plugin.json",
    name: "guard",
    description: "Guards",
    license: "MIT",
  });
  expect(antigravityHooks).toStrictEqual({
    "hooks/guard": {
      PreToolUse: [
        {
          matcher: String.raw`^(run_command|call_mcp_tool|mcp_x_a\.b)$`,
          hooks: [{ type: "command", command: "node ./hooks/guard.ts", timeout: 10 }],
        },
      ],
      PostToolUse: [
        {
          matcher: "^(read_file)$",
          hooks: [{ type: "command", command: "node ./hooks/guard.ts", timeout: 10 }],
        },
      ],
    },
    "hooks/telemetry": {
      Stop: [
        { type: "command", command: "node --use-env-proxy ./hooks/telemetry.ts", timeout: 20 },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.antigravity-files.prompt Sample hook on events and a tool that Antigravity has no counterpart for. */
const prompt = defineHook({
  entry: `${ROOT}hooks/prompt.ts`,
  on: { UserPromptSubmit: {}, SessionEnd: {}, PreToolUse: { tools: ["TodoWrite"] } },
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.keeps-only-what-antigravity-runs Checks that unsupported events, tools and modules are dropped while dependency installation stays. */
const keepsOnlyWhatAntigravityRuns = Effect.gen(function* keepsOnlyWhatAntigravityRuns() {
  const files = yield* antigravityFiles(
    {
      entry: `${ROOT}plugin.ts`,
      hooks: [prompt],
      modules: ["./register.ts"],
      installDependencies: true,
    },
    { name: "guard" },
  );
  const [, antigravityHooks] = yield* contentsOf(files);

  expect(antigravityHooks).toStrictEqual({
    "hooks/install-deps": {
      SessionStart: [{ type: "command", command: "sh ./hooks/install-deps.sh", timeout: 120 }],
    },
    "hooks/prompt": {
      PreInvocation: [{ type: "command", command: "sh ./hooks/install-deps.sh prompt.ts" }],
    },
  });
});

/** @hime5 agent-effect-plugins.test.antigravity-files.bundled-hook Sample asynchronous hook that runs a prebuilt file with arguments instead of its source entry. */
const bundledHook = defineHook({
  entry: `${ROOT}src/app/stop.ts`,
  on: { Stop: {} },
  command: ["dist/main.mjs", "hook", "stop"],
  async: true,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.runs-the-bundled-command Checks that both Claude and Antigravity settings run the prebuilt file with its arguments. */
const runsTheBundledCommand = Effect.gen(function* runsTheBundledCommand() {
  const plugin = { entry: `${ROOT}plugin.ts`, hooks: [bundledHook] };
  const claude = yield* claudeFiles(plugin, { name: "guard" });
  const antigravity = yield* antigravityFiles(plugin, { name: "guard" });
  const [, claudeHooks] = yield* contentsOf(claude);
  const [, antigravityHooks] = yield* contentsOf(antigravity);

  expect(claudeHooks).toStrictEqual({
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "node",
              args: [`\${CLAUDE_PLUGIN_ROOT}/dist/main.mjs`, "hook", "stop"],
              async: true,
            },
          ],
        },
      ],
    },
  });
  expect(antigravityHooks).toStrictEqual({
    "dist/main": { Stop: [{ type: "command", command: "node ./dist/main.mjs hook stop" }] },
  });
});

describe("antigravityFiles", () => {
  it.effect(
    "writes Antigravity's plugin.json and hooks.json from the same hooks",
    () => writesAntigravityFiles,
  );

  it.effect(
    "leaves out the events, tools and modules that Antigravity does not run",
    () => keepsOnlyWhatAntigravityRuns,
  );

  it.effect("runs a bundled file with its arguments", () => runsTheBundledCommand);
});
