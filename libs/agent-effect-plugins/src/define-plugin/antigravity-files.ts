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
  installTimeoutOf,
  installerArgsOf,
  launchOf,
  moduleIn,
  needsInstallOnly,
  perHook,
  nodeFlagsOf,
  stopsOnFailure,
  timeoutOf,
  triggersOf,
} from "./hook-commands.ts";
import type { HookCall } from "./hook-commands.ts";
import { INSTALL_DEPS_FILE } from "./install-deps.ts";
import { formatted } from "./layout.ts";
import type { PackageFields, PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.antigravity-files.manifest-file */
export const ANTIGRAVITY_MANIFEST_FILE = ".antigravity-plugin/plugin.json";

/** @hime5 agent-effect-plugins.antigravity-files.hooks-file */
export const ANTIGRAVITY_HOOKS_FILE = "hooks.json";

/** @hime5 agent-effect-plugins.antigravity-files.indent */
const INDENT = 2;

/** @hime5 agent-effect-plugins.antigravity-files.installer */
const INSTALLER = `./${INSTALL_DEPS_FILE}`;

/** @hime5 agent-effect-plugins.antigravity-files.install-group */
const INSTALL_GROUP = "hooks/install-deps";

/** @hime5 agent-effect-plugins.antigravity-files.plain-word */
const PLAIN_WORD = /^[\w@%+=:,./-]+$/u;

/** @hime5 agent-effect-plugins.antigravity-files.module-extensions */
const MODULE_EXTENSIONS: readonly string[] = [
  ".ts",
  ".tsx",
  ".mts",
  ".mtsx",
  ".cts",
  ".ctsx",
  ".js",
  ".jsx",
  ".mjs",
  ".mjsx",
  ".cjs",
  ".cjsx",
];

/** @hime5 agent-effect-plugins.antigravity-files.start */
const START = 0;

/** @hime5 agent-effect-plugins.antigravity-files.single-quote */
const SINGLE_QUOTE = "'";

/** @hime5 agent-effect-plugins.antigravity-files.double-quote */
const DOUBLE_QUOTE = '"';

/** @hime5 agent-effect-plugins.antigravity-files.events */
const EVENTS: Readonly<Partial<Record<HookEvent, AntigravityEvent>>> = {
  SessionStart: FLAT_EVENT.SessionStart,
  PreToolUse: TOOL_EVENT.PreToolUse,
  PostToolUse: TOOL_EVENT.PostToolUse,
  UserPromptSubmit: FLAT_EVENT.PreInvocation,
  Stop: FLAT_EVENT.Stop,
};

/** @hime5 agent-effect-plugins.antigravity-files.tool-event-set */
const TOOL_EVENT_SET: ReadonlySet<AntigravityEvent> = new Set(TOOL_EVENTS);

/** @hime5 agent-effect-plugins.antigravity-files.entry */
type Entry = Readonly<{
  event: AntigravityEvent;
  handler: AntigravityHandler;
  matcher: Option.Option<string>;
}>;

/** @hime5 agent-effect-plugins.antigravity-files.named */
type Named = readonly [string, readonly Entry[]];

const quoted = (word: string): string =>
  Option.match(when(PLAIN_WORD.test(word)), {
    onNone: () => `'${Str.replaceAll(SINGLE_QUOTE, String.raw`'\''`)(word)}'`,
    onSome: () => word,
  });

const commandLine = (words: readonly string[]): string =>
  pipe(words, Arr.map(quoted), Arr.join(" "));

const handlerOf = (command: string, timeout: Option.Option<number>): AntigravityHandler => ({
  type: "command",
  command,
  ...Option.match(timeout, { onNone: () => ({}), onSome: (seconds) => ({ timeout: seconds }) }),
});

/** @hime5 agent-effect-plugins.antigravity-files.failure-reason */
const FAILURE_REASON =
  "A hook that guards this failed or did not finish in time, so it was stopped.";

/** @hime5 agent-effect-plugins.antigravity-files.answers-on-failure */
const ANSWERS_ON_FAILURE: Readonly<Partial<Record<HookEvent, string>>> = {
  PreToolUse: `{'decision':'deny','reason':'${FAILURE_REASON}'}`,
  UserPromptSubmit: `{'injectSteps':[{'errorMessage':{'userMessage':'${FAILURE_REASON}'}}],'terminationBehavior':'terminate'}`,
};

const answeringOnFailure =
  ({ hook, event }: HookCall) =>
  (command: string): string =>
    pipe(
      Option.fromUndefinedOr(ANSWERS_ON_FAILURE[event]),
      Option.filter(() => stopsOnFailure(hook, event)),
      Option.match({
        onNone: () => command,
        onSome: (answer) =>
          `${command} || node -p "JSON.stringify(${answer})" || echo ${quoted(Str.replaceAll(SINGLE_QUOTE, DOUBLE_QUOTE)(answer))}`,
      }),
    );

const commandOf =
  (installs: boolean) =>
  (call: HookCall): string =>
    pipe(
      Option.match(when(installs), {
        onNone: () => {
          const { file, args } = launchOf(call.module, call.hook);
          const flags = nodeFlagsOf(call.hook, call.timeout);
          return commandLine(["node", ...flags, `./${file}`, ...args]);
        },
        onSome: () => commandLine(["sh", INSTALLER, ...installerArgsOf(call)]),
      }),
      answeringOnFailure(call),
    );

const entryOf = (
  event: AntigravityEvent,
  trigger: TriggerData,
  handler: AntigravityHandler,
): Option.Option<Entry> =>
  Option.match(when(TOOL_EVENT_SET.has(event)), {
    onNone: () => Option.some<Entry>({ event, handler, matcher: Option.none() }),
    onSome: () => Option.map(matcherOf(trigger), (matcher): Entry => ({ event, handler, matcher })),
  });

const handlersOf = (entries: readonly Entry[], event: FlatEvent): readonly AntigravityHandler[] =>
  pipe(
    entries,
    Arr.filter((entry) => entry.event === event),
    Arr.map(({ handler }) => handler),
  );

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

const present = <Item>(
  items: readonly Item[],
  field: (list: readonly Item[]) => AntigravityHookGroup,
): AntigravityHookGroup =>
  pipe(
    Option.liftPredicate(items, Arr.isReadonlyArrayNonEmpty),
    Option.match({ onNone: () => ({}), onSome: field }),
  );

const groupOf = (entries: readonly Entry[]): AntigravityHookGroup => ({
  ...present(handlersOf(entries, FLAT_EVENT.SessionStart), (list) => ({ SessionStart: list })),
  ...present(matchedOf(entries, TOOL_EVENT.PreToolUse), (list) => ({ PreToolUse: list })),
  ...present(matchedOf(entries, TOOL_EVENT.PostToolUse), (list) => ({ PostToolUse: list })),
  ...present(handlersOf(entries, FLAT_EVENT.PreInvocation), (list) => ({ PreInvocation: list })),
  ...present(handlersOf(entries, FLAT_EVENT.Stop), (list) => ({ Stop: list })),
});

const groupNameOf = (module: string): string =>
  pipe(
    MODULE_EXTENSIONS,
    Arr.findFirst((extension) => Str.endsWith(extension)(module)),
    Option.match({
      onNone: () => module,
      onSome: (extension) => Str.slice(START, module.length - extension.length)(module),
    }),
  );

/** @hime5 agent-effect-plugins.antigravity-files.default-timeout */
const DEFAULT_TIMEOUT = 30;

const limitOf = (hook: HookData, event: HookEvent, trigger: TriggerData): Option.Option<number> =>
  pipe(
    timeoutOf(hook, trigger),
    Option.orElse(() => Option.liftPredicate(DEFAULT_TIMEOUT, () => stopsOnFailure(hook, event))),
  );

const entriesOf = (hook: HookData, module: string, installs: boolean): readonly Entry[] =>
  pipe(
    triggersOf(hook.on),
    Arr.flatMap(([event, trigger]) =>
      pipe(
        Option.fromUndefinedOr(EVENTS[event]),
        Option.flatMap((target) => {
          const timeout = limitOf(hook, event, trigger);
          const seconds = Option.match(when(installs), {
            onNone: () => timeout,
            onSome: () => installTimeoutOf(event, timeout),
          });
          const command = commandOf(installs)({ hook, module, event, timeout });
          return entryOf(target, trigger, handlerOf(command, seconds));
        }),
        Option.toArray,
      ),
    ),
  );

const namedEntriesOf = Effect.fn(function* namedEntriesOf(
  root: string,
  installs: boolean,
  hook: HookData,
) {
  const module = yield* moduleIn(root, hook);
  const entries = entriesOf(hook, module, installs);
  const named: Named = [groupNameOf(launchOf(module, hook).file), entries];
  return named;
});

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

const hooksFileOf = Effect.fn(function* hooksFileOf(plugin: PluginData) {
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

const encodeManifest = Schema.encodeEffect(
  Schema.fromJsonString(AntigravityManifestSchema, { space: INDENT }),
);

const encodeHooks = Schema.encodeEffect(
  Schema.fromJsonString(AntigravityHooksFileSchema, { space: INDENT }),
);

const manifestOf = (
  plugin: PluginData,
  { name, description, version }: PackageFields,
): AntigravityManifest => {
  const { author, homepage, repository, license, keywords } = plugin.manifest ?? {};
  const optional = pipe(
    { description, version, author, homepage, repository, license, keywords },
    Record.filter(Predicate.isNotUndefined),
  );
  return { $schema: MANIFEST_SCHEMA_URL, name, ...optional };
};

export const antigravityFiles = Effect.fn(function* antigravityFiles(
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
