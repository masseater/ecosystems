import { Array as Arr, Effect, Option, Record, Schema, String as Str, pipe } from "effect";

import type { HookEvent } from "#/claude/index.ts";

import type { HookData, PluginData, TriggerData } from "./definition.ts";
import {
  INSTALL_TIMEOUT,
  asyncOf,
  fromHooksDir,
  installTimeoutOf,
  launchOf,
  moduleIn,
  needsInstallOnly,
  perHook,
  timeoutOf,
  triggersOf,
} from "./hook-commands.ts";
import { INSTALL_DEPS_FILE } from "./install-deps.ts";
import { formatted } from "./layout.ts";
import { HooksFileSchema, PluginManifestSchema } from "./manifest.ts";
import type { HookGroup, HooksFile, PluginManifest } from "./manifest.ts";
import type { PackageFields, PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.claude-files.default-hooks-file Hooks file location Claude Code reads without the manifest pointing to it. */
export const DEFAULT_HOOKS_FILE = "hooks/hooks.json";

/** @hime5 agent-effect-plugins.claude-files.manifest-file Path inside a plugin where Claude Code reads the plugin manifest. */
const MANIFEST_FILE = ".claude-plugin/plugin.json";

/** @hime5 agent-effect-plugins.claude-files.plugin-root Variable reference Claude Code expands to the installed plugin folder in hook commands. */
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

/** @hime5 agent-effect-plugins.claude-files.indent Spaces per nesting level in the generated Claude Code JSON files. */
const INDENT = 2;

/** @hime5 agent-effect-plugins.claude-files.installer Path of the dependency install script as Claude Code hook commands reference it. */
const INSTALLER = `${PLUGIN_ROOT}/${INSTALL_DEPS_FILE}`;

/** @hime5 agent-effect-plugins.claude-files.regex-special Regular expression metacharacters escaped when tool names become a matcher pattern. */
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

const escaped = Str.replaceAll(REGEX_SPECIAL, String.raw`\$&`);

const toolsMatcher = (tools: readonly string[]): string =>
  `^(${pipe(tools, Arr.map(escaped), Arr.join("|"))})$`;

const matcherOf = (trigger: TriggerData): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(trigger.tools),
    Option.map(toolsMatcher),
    Option.orElse(() => Option.fromUndefinedOr(trigger.matcher)),
  );

type Command = Readonly<{
  command: string;
  args: readonly string[];
  timeout: Option.Option<number>;
  async: Partial<Readonly<{ async: true }>>;
}>;

const nodeCommand = (hook: HookData, module: string, timeout: Option.Option<number>): Command => {
  const { file, args } = launchOf(module, hook);
  return {
    command: "node",
    args: [...(hook.node ?? []), `${PLUGIN_ROOT}/${file}`, ...args],
    timeout,
    async: asyncOf(hook),
  };
};

const installerCommand =
  (event: HookEvent, hook: HookData, module: string) =>
  (timeout: Option.Option<number>): Command => ({
    command: "sh",
    args: [INSTALLER, fromHooksDir(module), ...(hook.node ?? [])],
    timeout: installTimeoutOf(event, timeout),
    async: asyncOf(hook),
  });

const groupOf = (trigger: TriggerData, { command, args, timeout, async }: Command): HookGroup => {
  const entry = {
    type: "command" as const,
    command,
    args,
    ...Option.match(timeout, { onNone: () => ({}), onSome: (seconds) => ({ timeout: seconds }) }),
    ...async,
  };
  const matcher = Option.match(matcherOf(trigger), {
    onNone: () => ({}),
    onSome: (text) => ({ matcher: text }),
  });
  return { ...matcher, hooks: [entry] };
};

const groupsOf = Effect.fn("groupsOf")(function* groupsOf(
  root: string,
  installs: boolean,
  hook: HookData,
) {
  const module = yield* moduleIn(root, hook);
  return pipe(
    triggersOf(hook.on),
    Arr.map(([event, trigger]): readonly [string, HookGroup] => {
      const timeout = timeoutOf(hook, trigger);
      const command = Option.match(Option.liftPredicate(installs, Boolean), {
        onNone: () => nodeCommand(hook, module, timeout),
        onSome: () => installerCommand(event, hook, module)(timeout),
      });
      return [event, groupOf(trigger, command)];
    }),
  );
});

const installOnly = (plugin: PluginData): readonly (readonly [string, HookGroup])[] =>
  pipe(
    Option.liftPredicate(plugin, needsInstallOnly),
    Option.map((): readonly [string, HookGroup] => [
      "SessionStart",
      { hooks: [{ type: "command", command: "sh", args: [INSTALLER], timeout: INSTALL_TIMEOUT }] },
    ]),
    Option.toArray,
  );

const modulesOf = (plugin: PluginData): Partial<Pick<HooksFile, "modules">> =>
  pipe(
    Option.fromUndefinedOr(plugin.modules),
    Option.filter(Arr.isReadonlyArrayNonEmpty),
    Option.match({ onNone: () => ({}), onSome: (modules) => ({ modules }) }),
  );

const hooksFileOf = Effect.fn("hooksFileOf")(function* hooksFileOf(plugin: PluginData) {
  const entries = yield* perHook(plugin, groupsOf);
  return pipe(
    [installOnly(plugin), ...entries],
    Arr.flatten,
    Arr.groupBy(([event]): string => event),
    Record.map(Arr.map(([, group]) => group)),
    (grouped): HooksFile => ({ ...modulesOf(plugin), hooks: grouped }),
  );
});

const encodeManifest = Schema.encodeEffect(
  Schema.fromJsonString(PluginManifestSchema, { space: INDENT }),
);

const encodeHooks = Schema.encodeEffect(Schema.fromJsonString(HooksFileSchema, { space: INDENT }));

const manifestOf = (
  plugin: PluginData,
  { name, description }: PackageFields,
  named: Option.Option<string>,
): PluginManifest => ({
  name,
  ...Option.match(Option.fromUndefinedOr(description), {
    onNone: () => ({}),
    onSome: (text) => ({ description: text }),
  }),
  ...plugin.manifest,
  ...Option.match(named, { onNone: () => ({}), onSome: (path) => ({ hooks: `./${path}` }) }),
});

export const hasHooksFile = (plugin: PluginData): boolean =>
  Arr.isReadonlyArrayNonEmpty(plugin.hooks ?? []) ||
  Arr.isReadonlyArrayNonEmpty(plugin.modules ?? []) ||
  plugin.installDependencies === true;

export const claudeFiles = Effect.fn("claudeFiles")(function* claudeFiles(
  plugin: PluginData,
  fields: PackageFields,
) {
  const writesHooks = hasHooksFile(plugin);
  const hooksPath = plugin.hooksFile ?? DEFAULT_HOOKS_FILE;
  const named = pipe(
    Option.liftPredicate(hooksPath, () => writesHooks),
    Option.filter((path) => path !== DEFAULT_HOOKS_FILE),
  );
  const manifest = yield* encodeManifest(manifestOf(plugin, fields, named)).pipe(Effect.orDie);
  const hooksText = yield* pipe(
    Option.liftPredicate(plugin, () => writesHooks),
    Option.map((data) =>
      hooksFileOf(data).pipe(Effect.flatMap((file) => encodeHooks(file).pipe(Effect.orDie))),
    ),
    Effect.transposeOption,
  );
  return [
    { path: MANIFEST_FILE, text: `${formatted(manifest)}\n` },
    ...Option.match(hooksText, {
      onNone: (): readonly PluginFile[] => [],
      onSome: (text): readonly PluginFile[] => [{ path: hooksPath, text: `${formatted(text)}\n` }],
    }),
  ];
});
