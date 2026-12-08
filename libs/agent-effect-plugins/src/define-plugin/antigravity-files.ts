import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  Record,
  Schema,
  String as Str,
  pipe,
} from "effect";

import {
  AntigravityHooksFileSchema,
  AntigravityManifestSchema,
  TOOL_EVENTS,
  MANIFEST_SCHEMA_URL,
  FLAT_EVENT,
  TOOL_EVENT,
} from "#/antigravity/index.ts";
import type {
  AntigravityEvent,
  AntigravityHandler,
  AntigravityHookGroup,
  AntigravityHooksFile,
  AntigravityManifest,
  AntigravityMatched,
  AntigravityToolEvent,
  FlatEvent,
} from "#/antigravity/index.ts";
import type { HookEvent } from "#/claude/index.ts";

import { matcherOf, when } from "./antigravity-matcher.ts";
import type { HookData, PluginData, TriggerData } from "./definition.ts";
import {
  INSTALL_TIMEOUT,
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
import type { PackageFields, PluginFile } from "./plugin-file.ts";

/**
 * Path inside a plugin where Antigravity reads the plugin manifest.
 * @hime5 agent-effect-plugins.antigravity-files.manifest-file
 */
export const ANTIGRAVITY_MANIFEST_FILE = ".antigravity-plugin/plugin.json";

/**
 * Path inside a plugin where Antigravity reads hook registrations.
 * @hime5 agent-effect-plugins.antigravity-files.hooks-file
 */
export const ANTIGRAVITY_HOOKS_FILE = "hooks.json";

/**
 * Spaces per nesting level in the generated Antigravity JSON files.
 * @hime5 agent-effect-plugins.antigravity-files.indent
 */
const INDENT = 2;

/**
 * Relative path of the dependency install script that Antigravity hook commands run first.
 * @hime5 agent-effect-plugins.antigravity-files.installer
 */
const INSTALLER = `./${INSTALL_DEPS_FILE}`;

/**
 * Hook group name for the session start entry that only installs dependencies.
 * @hime5 agent-effect-plugins.antigravity-files.install-group
 */
const INSTALL_GROUP = "hooks/install-deps";

/**
 * Characters a shell word may hold without quoting in a generated command line.
 * @hime5 agent-effect-plugins.antigravity-files.plain-word
 */
const PLAIN_WORD = /^[\w@%+=:,./-]+$/u;

/**
 * Script file extension stripped from a hook module path to name its hook group.
 * @hime5 agent-effect-plugins.antigravity-files.module-extension
 */
const MODULE_EXTENSION = /\.[cm]?[jt]sx?$/u;

/**
 * Matches single quotes that must be escaped when a shell word is wrapped in single quotes.
 * @hime5 agent-effect-plugins.antigravity-files.single-quote
 */
const SINGLE_QUOTE = /'/gu;

/**
 * Maps Claude Code hook events to the Antigravity events that fire at the same moment; events
 * without a counterpart are left out.
 * @hime5 agent-effect-plugins.antigravity-files.events
 */
const EVENTS: Readonly<Partial<Record<HookEvent, AntigravityEvent>>> = {
  SessionStart: FLAT_EVENT.SessionStart,
  PreToolUse: TOOL_EVENT.PreToolUse,
  PostToolUse: TOOL_EVENT.PostToolUse,
  UserPromptSubmit: FLAT_EVENT.PreInvocation,
  Stop: FLAT_EVENT.Stop,
};

/**
 * Antigravity events tied to a tool call, which need a matcher choosing the tools.
 * @hime5 agent-effect-plugins.antigravity-files.tool-event-set
 */
const TOOL_EVENT_SET: ReadonlySet<AntigravityEvent> = new Set(TOOL_EVENTS);

/**
 * One Antigravity hook registration before grouping: its event, command handler and optional tool
 * matcher.
 */
type Entry = Readonly<{
  event: AntigravityEvent;
  handler: AntigravityHandler;
  matcher: Option.Option<string>;
}>;

/** Hook registrations gathered under the group name they are written with. */
type Named = readonly [string, readonly Entry[]];

/** Shell-quotes a word unless it is made only of safe characters. */
const quoted = (word: string): string =>
  Option.match(when(PLAIN_WORD.test(word)), {
    onNone: () => `'${Str.replaceAll(SINGLE_QUOTE, String.raw`'\''`)(word)}'`,
    onSome: () => word,
  });

/** Joins words into one shell command line, quoting where needed. */
const commandLine = (words: readonly string[]): string =>
  pipe(words, Arr.map(quoted), Arr.join(" "));

/** Builds the command handler Antigravity runs, with a timeout when one is set. */
const handlerOf = (command: string, timeout: Option.Option<number>): AntigravityHandler => ({
  type: "command",
  command,
  ...Option.match(timeout, { onNone: () => ({}), onSome: (seconds) => ({ timeout: seconds }) }),
});

/**
 * Shell command for a hook, either running its module with Node or first going through the
 * dependency installer.
 */
const commandOf = (hook: HookData, module: string, installs: boolean): string =>
  Option.match(when(installs), {
    onNone: () => {
      const { file, args } = launchOf(module, hook);
      return commandLine(["node", ...(hook.node ?? []), `./${file}`, ...args]);
    },
    onSome: () => commandLine(["sh", INSTALLER, fromHooksDir(module), ...(hook.node ?? [])]),
  });

/**
 * Builds a registration for an event, dropping a tool event whose trigger cannot be expressed as a
 * matcher.
 */
const entryOf = (
  event: AntigravityEvent,
  trigger: TriggerData,
  handler: AntigravityHandler,
): Option.Option<Entry> =>
  Option.match(when(TOOL_EVENT_SET.has(event)), {
    onNone: () => Option.some<Entry>({ event, handler, matcher: Option.none() }),
    onSome: () => Option.map(matcherOf(trigger), (matcher): Entry => ({ event, handler, matcher })),
  });

/** Picks the handlers registered for an event that takes no matcher. */
const handlersOf = (entries: readonly Entry[], event: FlatEvent): readonly AntigravityHandler[] =>
  pipe(
    entries,
    Arr.filter((entry) => entry.event === event),
    Arr.map(({ handler }) => handler),
  );

/** Picks the registrations for a tool event together with their matchers. */
const matchedOf = (
  entries: readonly Entry[],
  event: AntigravityToolEvent,
): readonly AntigravityMatched[] =>
  pipe(
    entries,
    Arr.filter((entry) => entry.event === event),
    Arr.map(({ handler, matcher }) => ({
      ...Option.match(matcher, { onNone: () => ({}), onSome: (text) => ({ matcher: text }) }),
      hooks: [handler],
    })),
  );

/** Adds a field to a hook group only when it has items, so empty events are left out. */
const present = <Item>(
  items: readonly Item[],
  field: (list: readonly Item[]) => AntigravityHookGroup,
): AntigravityHookGroup =>
  pipe(
    Option.liftPredicate(items, Arr.isReadonlyArrayNonEmpty),
    Option.match({ onNone: () => ({}), onSome: field }),
  );

/** Arranges registrations into the per-event structure of an Antigravity hook group. */
const groupOf = (entries: readonly Entry[]): AntigravityHookGroup => ({
  ...present(handlersOf(entries, FLAT_EVENT.SessionStart), (list) => ({ SessionStart: list })),
  ...present(matchedOf(entries, TOOL_EVENT.PreToolUse), (list) => ({ PreToolUse: list })),
  ...present(matchedOf(entries, TOOL_EVENT.PostToolUse), (list) => ({ PostToolUse: list })),
  ...present(handlersOf(entries, FLAT_EVENT.PreInvocation), (list) => ({ PreInvocation: list })),
  ...present(handlersOf(entries, FLAT_EVENT.Stop), (list) => ({ Stop: list })),
});

/** Derives a hook group name from a module path without its script extension. */
const groupNameOf = (module: string): string => Str.replace(MODULE_EXTENSION, "")(module);

/**
 * Turns each trigger of a hook into Antigravity registrations, with installer timeouts when
 * dependencies are installed first.
 */
const entriesOf = (hook: HookData, command: string, installs: boolean): readonly Entry[] =>
  pipe(
    triggersOf(hook.on),
    Arr.flatMap(([event, trigger]) =>
      pipe(
        Option.fromUndefinedOr(EVENTS[event]),
        Option.flatMap((target) => {
          const timeout = timeoutOf(hook, trigger);
          const seconds = Option.match(when(installs), {
            onNone: () => timeout,
            onSome: () => installTimeoutOf(event, timeout),
          });
          return entryOf(target, trigger, handlerOf(command, seconds));
        }),
        Option.toArray,
      ),
    ),
  );

/**
 * Resolves a hook's module and returns its registrations under the group name derived from that
 * module.
 */
const namedEntriesOf = Effect.fn("namedEntriesOf")(function* namedEntriesOf(
  root: string,
  installs: boolean,
  hook: HookData,
) {
  const module = yield* moduleIn(root, hook);
  const entries = entriesOf(hook, commandOf(hook, module, installs), installs);
  const named: Named = [groupNameOf(launchOf(module, hook).file), entries];
  return named;
});

/**
 * Session start registration that only installs dependencies, present when no hook installs them
 * itself.
 */
const installEntries = (plugin: PluginData): readonly Named[] =>
  pipe(
    when(needsInstallOnly(plugin)),
    Option.map((): Named => [
      INSTALL_GROUP,
      [
        {
          event: FLAT_EVENT.SessionStart,
          handler: handlerOf(commandLine(["sh", INSTALLER]), Option.some(INSTALL_TIMEOUT)),
          matcher: Option.none(),
        },
      ],
    ]),
    Option.toArray,
  );

/** Builds the Antigravity hooks file from all hooks of a plugin, grouped by module. */
const hooksFileOf = Effect.fn("hooksFileOf")(function* hooksFileOf(plugin: PluginData) {
  const named = yield* perHook(plugin, namedEntriesOf);
  const file: AntigravityHooksFile = pipe(
    [...installEntries(plugin), ...named],
    Arr.groupBy(([name]): string => name),
    Record.map(Arr.flatMap(([, entries]) => entries)),
    Record.filter(Arr.isReadonlyArrayNonEmpty),
    Record.map(groupOf),
  );
  return file;
});

/** Serializes an Antigravity plugin manifest as indented JSON text. */
const encodeManifest = Schema.encodeEffect(
  Schema.fromJsonString(AntigravityManifestSchema, { space: INDENT }),
);

/** Serializes an Antigravity hooks file as indented JSON text. */
const encodeHooks = Schema.encodeEffect(
  Schema.fromJsonString(AntigravityHooksFileSchema, { space: INDENT }),
);

/**
 * Assembles the Antigravity manifest from package fields and the optional metadata of a plugin
 * definition.
 */
const manifestOf = (
  plugin: PluginData,
  { name, description }: PackageFields,
): AntigravityManifest => {
  const { author, homepage, repository, license, keywords } = plugin.manifest ?? {};
  const optional = pipe(
    { description, author, homepage, repository, license, keywords },
    Record.filter(Predicate.isNotUndefined),
  );
  return { $schema: MANIFEST_SCHEMA_URL, name, ...optional };
};

/**
 * Renders the files an Antigravity plugin needs: the manifest, and the hooks file when there are
 * hooks.
 */
export const antigravityFiles = Effect.fn("antigravityFiles")(function* antigravityFiles(
  plugin: PluginData,
  fields: PackageFields,
) {
  const manifest = yield* encodeManifest(manifestOf(plugin, fields)).pipe(Effect.orDie);
  const hooks = yield* hooksFileOf(plugin);
  const hooksText = yield* pipe(
    Option.liftPredicate(hooks, (file) => !Record.isEmptyRecord(file)),
    Option.map((file) => encodeHooks(file).pipe(Effect.orDie)),
    Effect.transposeOption,
  );
  return [
    { path: ANTIGRAVITY_MANIFEST_FILE, text: `${formatted(manifest)}\n` },
    ...Option.match(hooksText, {
      onNone: (): readonly PluginFile[] => [],
      onSome: (text): readonly PluginFile[] => [
        { path: ANTIGRAVITY_HOOKS_FILE, text: `${formatted(text)}\n` },
      ],
    }),
  ];
});
