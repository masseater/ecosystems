import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, it, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { defineHook } from "#/claude/index.ts";

import { antigravityFiles } from "./antigravity-files.ts";
import { claudeFiles } from "./claude-files.ts";
import type { PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.test.antigravity-files.root */
const ROOT = "file:///repo/plugins/guard/";

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const contentsOf = (
  files: readonly PluginFile[],
): Effect.Effect<readonly unknown[], Schema.SchemaError> =>
  Effect.forEach(files, ({ text }) => decodeJson(text), { concurrency: 1 });

/** @hime5 agent-effect-plugins.test.antigravity-files.guard */
const guard = defineHook({
  entry: `${ROOT}hooks/guard.ts`,
  on: { PreToolUse: { tools: ["Bash", "mcp__x__a.b"] }, PostToolUse: { matcher: "^Read$" } },
  timeout: 10,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.telemetry */
const telemetry = defineHook({
  entry: `${ROOT}hooks/telemetry.ts`,
  on: { Stop: { timeout: 20 } },
  node: ["--use-env-proxy"],
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.guard-commands */
const GUARD_COMMANDS = [
  { type: "command", command: "node --process-timeout=9000ms ./hooks/guard.ts", timeout: 10 },
];

/** @hime5 agent-effect-plugins.test.antigravity-files.writes-antigravity-files */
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
          matcher: String.raw`^(\x72un_command|call_mcp_tool|\x6dcp_x_a\.b)$`,
          hooks: GUARD_COMMANDS,
        },
      ],
      PostToolUse: [
        {
          matcher: String.raw`^(\x72ead_file)$`,
          hooks: GUARD_COMMANDS,
        },
      ],
    },
    "hooks/telemetry": {
      Stop: [
        {
          type: "command",
          command: "node --use-env-proxy --process-timeout=18000ms ./hooks/telemetry.ts",
          timeout: 20,
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.antigravity-files.prompt */
const prompt = defineHook({
  entry: `${ROOT}hooks/prompt.ts`,
  on: { UserPromptSubmit: {}, SessionEnd: {}, PreToolUse: { tools: ["TodoWrite"] } },
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.keeps-only-what-antigravity-runs */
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

/** @hime5 agent-effect-plugins.test.antigravity-files.names */
const names = defineHook({
  entry: `${ROOT}hooks/names.ts`,
  on: { PreToolUse: { matcher: "Edit, mcp__x__a" }, PostToolUse: { matcher: "mcp__x" } },
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.takes-a-matcher-of-names-as-names */
const takesAMatcherOfNamesAsNames = Effect.gen(function* takesAMatcherOfNamesAsNames() {
  const plugin = { entry: `${ROOT}plugin.ts`, hooks: [names] };
  const files = yield* antigravityFiles(plugin, { name: "guard" });
  const [, antigravityHooks] = yield* contentsOf(files);

  expect(antigravityHooks).toStrictEqual({
    "hooks/names": {
      PreToolUse: [
        {
          matcher: String.raw`^(\x65dit_file|call_mcp_tool|\x6dcp_x_a)$`,
          hooks: [{ type: "command", command: "node ./hooks/names.ts" }],
        },
      ],
    },
  });
});

/** @hime5 agent-effect-plugins.test.antigravity-files.bundled-hook */
const bundledHook = defineHook({
  entry: `${ROOT}src/app/stop.ts`,
  on: { Stop: {} },
  command: ["dist/main.mjs", "hook", "stop"],
  async: true,
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.runs-the-bundled-command */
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

/** @hime5 agent-effect-plugins.test.antigravity-files.strict-guard */
const strictGuard = defineHook({
  entry: `${ROOT}hooks/strict.ts`,
  on: { UserPromptSubmit: {}, PreToolUse: { tools: ["Bash", "Grep"] }, Stop: {} },
  onFailure: "block",
  run: () => Effect.succeed({}),
});

/** @hime5 agent-effect-plugins.test.antigravity-files.handler */
const Handler = Schema.Struct({ command: Schema.String });

/** @hime5 agent-effect-plugins.test.antigravity-files.handlers */
const Handlers = Schema.Tuple([Handler]);

/** @hime5 agent-effect-plugins.test.antigravity-files.matched */
const Matched = Schema.Struct({ matcher: Schema.String, hooks: Handlers });

/** @hime5 agent-effect-plugins.test.antigravity-files.strict-group */
const StrictGroup = Schema.Struct({
  PreToolUse: Schema.Tuple([Matched]),
  PreInvocation: Handlers,
  Stop: Handlers,
});

const strictIn = Schema.decodeUnknownEffect(Schema.Struct({ "hooks/strict": StrictGroup }));

const printedBy = Effect.fn(function* printedBy(command: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const text = yield* spawner.string(ChildProcess.make("sh", ["-c", command]));
  return yield* decodeJson(text);
});

/** @hime5 agent-effect-plugins.test.antigravity-files.reason */
const REASON = "A hook that guards this failed or did not finish in time, so it was stopped.";

/** @hime5 agent-effect-plugins.test.antigravity-files.denies-when-the-guard-fails */
const deniesWhenTheGuardFails = Effect.gen(function* deniesWhenTheGuardFails() {
  const plugin = { entry: `${ROOT}plugin.ts`, hooks: [strictGuard] };
  const files = yield* antigravityFiles(plugin, { name: "guard" });
  const [, hooks] = yield* contentsOf(files);
  const {
    "hooks/strict": {
      PreToolUse: [tool],
      PreInvocation: [prompted],
      Stop: [stop],
    },
  } = yield* strictIn(hooks);
  const [{ command }] = tool.hooks;
  const answers = yield* Effect.forEach([command, prompted.command], printedBy, {
    concurrency: 1,
  });

  expect(tool.matcher).toBe(String.raw`^(\x72un_command)$`);
  expect(stop.command).toBe("node --process-timeout=27000ms ./hooks/strict.ts");
  expect(answers).toStrictEqual([
    { decision: "deny", reason: REASON },
    {
      injectSteps: [{ errorMessage: { userMessage: REASON } }],
      terminationBehavior: "terminate",
    },
  ]);
});

layer(nodeServices)("antigravityFiles with onFailure", (test) => {
  test.effect("answers with a refusal when the guard cannot run", () => deniesWhenTheGuardFails);
});

describe("antigravityFiles", () => {
  it.effect("takes a matcher of plain names as the names", () => takesAMatcherOfNamesAsNames);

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
