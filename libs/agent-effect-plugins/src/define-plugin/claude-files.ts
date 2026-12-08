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

/**
 * Hooks file location Claude Code reads without the manifest pointing to it.
 * @hime5 agent-effect-plugins.claude-files.default-hooks-file
 */
export const DEFAULT_HOOKS_FILE = "hooks/hooks.json";

/**
 * Path inside a plugin where Claude Code reads the plugin manifest.
 * @hime5 agent-effect-plugins.claude-files.manifest-file
 */
const MANIFEST_FILE = ".claude-plugin/plugin.json";

/**
 * Variable reference Claude Code expands to the installed plugin folder in hook commands.
 * @hime5 agent-effect-plugins.claude-files.plugin-root
 */
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;

/**
 * Spaces per nesting level in the generated Claude Code JSON files.
 * @hime5 agent-effect-plugins.claude-files.indent
 */
const INDENT = 2;

/**
 * Path of the dependency install script as Claude Code hook commands reference it.
 * @hime5 agent-effect-plugins.claude-files.installer
 */
const INSTALLER = `${PLUGIN_ROOT}/${INSTALL_DEPS_FILE}`;

/**
 * Regular expression metacharacters escaped when tool names become a matcher pattern.
 * @hime5 agent-effect-plugins.claude-files.regex-special
 */
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

/** Escapes regular expression metacharacters so a tool name matches literally. */
const escaped = Str.replaceAll(REGEX_SPECIAL, String.raw`\$&`);

/** Builds an anchored pattern matching exactly the listed tools. */
const toolsMatcher = (tools: readonly string[]): string =>
  `^(${pipe(tools, Arr.map(escaped), Arr.join("|"))})$`;

/** Matcher of a trigger: built from its tool list, or its raw matcher when no tools are listed. */
const matcherOf = (trigger: TriggerData): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(trigger.tools),
    Option.map(toolsMatcher),
    Option.orElse(() => Option.fromUndefinedOr(trigger.matcher)),
  );

/** Program, arguments, timeout and background flag of one Claude Code hook handler. */
type Command = Readonly<{
  command: string;
  args: readonly string[];
  timeout: Option.Option<number>;
  async: Partial<Readonly<{ async: true }>>;
}>;

/** Handler that runs a hook module with Node from the plugin folder. */
const nodeCommand = (hook: HookData, module: string, timeout: Option.Option<number>): Command => {
  const { file, args } = launchOf(module, hook);
  return {
    command: "node",
    args: [...(hook.node ?? []), `${PLUGIN_ROOT}/${file}`, ...args],
    timeout,
    async: asyncOf(hook),
  };
};

/**
 * Handler that runs the dependency installer, which then starts the hook module, with a timeout
 * long enough for installing.
 */
const installerCommand =
  (event: HookEvent, hook: HookData, module: string) =>
  (timeout: Option.Option<number>): Command => ({
    command: "sh",
    args: [INSTALLER, fromHooksDir(module), ...(hook.node ?? [])],
    timeout: installTimeoutOf(event, timeout),
    async: asyncOf(hook),
  });

/** Wraps a handler into a hook group for its trigger, adding the matcher when there is one. */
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

/** Hook groups for every event a hook listens to, keyed by event. */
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

/**
 * Session start group that only installs dependencies, present when no hook installs them itself.
 */
const installOnly = (plugin: PluginData): readonly (readonly [string, HookGroup])[] =>
  pipe(
    Option.liftPredicate(plugin, needsInstallOnly),
    Option.map((): readonly [string, HookGroup] => [
      "SessionStart",
      { hooks: [{ type: "command", command: "sh", args: [INSTALLER], timeout: INSTALL_TIMEOUT }] },
    ]),
    Option.toArray,
  );

/** Modules field of the hooks file, written only when the plugin lists in-process modules. */
const modulesOf = (plugin: PluginData): Partial<Pick<HooksFile, "modules">> =>
  pipe(
    Option.fromUndefinedOr(plugin.modules),
    Option.filter(Arr.isReadonlyArrayNonEmpty),
    Option.match({ onNone: () => ({}), onSome: (modules) => ({ modules }) }),
  );

/** Builds the Claude Code hooks file from all hooks of a plugin, grouped by event. */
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

/** Serializes a Claude Code plugin manifest as indented JSON text. */
const encodeManifest = Schema.encodeEffect(
  Schema.fromJsonString(PluginManifestSchema, { space: INDENT }),
);

/** Serializes a Claude Code hooks file as indented JSON text. */
const encodeHooks = Schema.encodeEffect(Schema.fromJsonString(HooksFileSchema, { space: INDENT }));

/**
 * Assembles the Claude Code manifest from package fields and definition metadata, pointing to a
 * hooks file at a custom path.
 */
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

/**
 * Tells whether a plugin needs a hooks file because it has hooks, in-process modules or dependency
 * installation.
 */
export const hasHooksFile = (plugin: PluginData): boolean =>
  Arr.isReadonlyArrayNonEmpty(plugin.hooks ?? []) ||
  Arr.isReadonlyArrayNonEmpty(plugin.modules ?? []) ||
  plugin.installDependencies === true;

/**
 * Renders the files a Claude Code plugin needs: the manifest, and the hooks file when the plugin
 * uses hooks.
 */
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
