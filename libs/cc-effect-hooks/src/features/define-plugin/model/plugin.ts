import { Array as Arr, Effect, Option, Record, Schema, String as Str, pipe } from "effect";

import { HookInputs } from "#/entities/hook-input/index.ts";
import type { HookEvent } from "#/entities/hook-input/index.ts";
import type { AnyHook } from "#/features/define-hook/index.ts";

import { PluginModuleSchema } from "./definition.ts";
import type { HookData, PluginData, TriggerData } from "./definition.ts";
import { HooksFileSchema, PluginManifestSchema } from "./manifest.ts";
import type { HookGroup, HooksFile, ManifestFields, PluginManifest } from "./manifest.ts";

/** The hooks file Claude Code reads when plugin.json names none. */
export const DEFAULT_HOOKS_FILE = "hooks/hooks.json";

const MANIFEST_FILE = ".claude-plugin/plugin.json";
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;
const INDENT = 2;
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

/** A plugin: its module, its hooks and the fields of plugin.json it sets by hand. */
export type PluginDefinition = Readonly<{
  /** The plugin's definition module at the plugin root, as `import.meta.url`. */
  entry: string;
  hooks?: readonly AnyHook[];
  /** Where to write the command hooks, from the plugin root. */
  hooksFile?: string;
  manifest?: ManifestFields;
}>;

/**
 * Defines a plugin from its hooks and the fields of plugin.json it sets by hand.
 * @param {PluginDefinition} plugin The plugin's module, hooks and manifest fields.
 * @returns {PluginDefinition} The same plugin.
 */
export const definePlugin = (plugin: PluginDefinition): PluginDefinition => plugin;

const taggedError = Schema.TaggedError;

/** A hook's module is not under the plugin's root, so Claude Code cannot run it. */
export class HookOutsidePlugin extends taggedError<
  HookOutsidePlugin,
  { readonly brand: unique symbol }
>()("HookOutsidePlugin", { hook: Schema.String, root: Schema.String }) {}

/** A file the plugin definition generates, with its path from the plugin root. */
export type PluginFile = Readonly<{ path: string; text: string }>;

/** What plugin.json takes from the plugin's package.json. */
export type PackageFields = Readonly<{ name: string; description?: string }>;

type EventTrigger = readonly [HookEvent, TriggerData];

const rootOf = (entry: string): string => new URL(".", entry).href;

const moduleIn = (root: string, hook: HookData): Effect.Effect<string, HookOutsidePlugin> =>
  pipe(
    Option.liftPredicate(hook.entry, Str.startsWith(root)),
    Option.map(Str.slice(root.length)),
    Effect.fromOption,
    Effect.mapError(() => HookOutsidePlugin.make({ hook: hook.entry, root })),
  );

const escaped = Str.replaceAll(REGEX_SPECIAL, String.raw`\$&`);

const toolsMatcher = (tools: readonly string[]): string =>
  `^(${pipe(tools, Arr.map(escaped), Arr.join("|"))})$`;

const matcherOf = (trigger: TriggerData): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(trigger.tools),
    Option.map(toolsMatcher),
    Option.orElse(() => Option.fromUndefinedOr(trigger.matcher)),
  );

const triggerOf =
  (on: HookData["on"]) =>
  (event: HookEvent): Option.Option<EventTrigger> =>
    pipe(
      Option.fromUndefinedOr(on[event]),
      Option.map((trigger: TriggerData): EventTrigger => [event, trigger]),
    );

const triggersOf = (on: HookData["on"]): readonly EventTrigger[] =>
  pipe(Record.keys(HookInputs), Arr.map(triggerOf(on)), Arr.getSomes);

const groupOf =
  (hook: HookData, args: readonly string[]) =>
  ([event, trigger]: EventTrigger): readonly [string, HookGroup] => {
    const timeout = Option.firstSomeOf([
      Option.fromUndefinedOr(trigger.timeout),
      Option.fromUndefinedOr(hook.timeout),
    ]);
    const command = {
      type: "command" as const,
      command: "node",
      args,
      ...Option.match(timeout, { onNone: () => ({}), onSome: (seconds) => ({ timeout: seconds }) }),
    };
    const matcher = Option.match(matcherOf(trigger), {
      onNone: () => ({}),
      onSome: (text) => ({ matcher: text }),
    });
    return [event, { ...matcher, hooks: [command] }];
  };

const groupsOf = Effect.fn("groupsOf")(function* groupsOf(root: string, hook: HookData) {
  const module = yield* moduleIn(root, hook);
  const args = [...(hook.node ?? []), `${PLUGIN_ROOT}/${module}`];
  return pipe(triggersOf(hook.on), Arr.map(groupOf(hook, args)));
});

const hooksFileOf = Effect.fn("hooksFileOf")(function* hooksFileOf(
  root: string,
  hooks: readonly HookData[],
) {
  const entries = yield* Effect.forEach(hooks, (hook) => groupsOf(root, hook), {
    concurrency: 1,
  });
  return pipe(
    Arr.flatten(entries),
    Arr.groupBy(([event]): string => event),
    Record.map(Arr.map(([, group]) => group)),
    (grouped): HooksFile => ({ hooks: grouped }),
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

const hooksFileTextOf = Effect.fn("hooksFileTextOf")(function* hooksFileTextOf(
  root: string,
  hooks: Arr.NonEmptyReadonlyArray<HookData>,
) {
  const file = yield* hooksFileOf(root, hooks);
  return yield* encodeHooks(file).pipe(Effect.orDie);
});

/**
 * The plugin.json and hooks file that the plugin definition describes.
 */
export const pluginFiles = Effect.fn("pluginFiles")(function* pluginFiles(
  plugin: PluginData,
  fields: PackageFields,
) {
  const hooks = Option.liftPredicate(plugin.hooks ?? [], Arr.isReadonlyArrayNonEmpty);
  const hooksPath = plugin.hooksFile ?? DEFAULT_HOOKS_FILE;
  const named = pipe(
    hooks,
    Option.map(() => hooksPath),
    Option.filter((path) => path !== DEFAULT_HOOKS_FILE),
  );
  const manifest = yield* encodeManifest(manifestOf(plugin, fields, named)).pipe(Effect.orDie);
  const hooksText = yield* pipe(
    hooks,
    Option.map((list) => hooksFileTextOf(rootOf(plugin.entry), list)),
    Effect.transposeOption,
  );
  return [
    { path: MANIFEST_FILE, text: `${manifest}\n` },
    ...Option.match(hooksText, {
      onNone: (): readonly PluginFile[] => [],
      onSome: (text): readonly PluginFile[] => [{ path: hooksPath, text: `${text}\n` }],
    }),
  ];
});

const decodeModule = Schema.decodeUnknownEffect(PluginModuleSchema);

/**
 * The files of a loaded plugin definition module, whose default export is the plugin.
 */
export const moduleFiles = Effect.fn("moduleFiles")(function* moduleFiles(
  loaded: unknown,
  fields: PackageFields,
) {
  const plugin = yield* decodeModule(loaded);
  return yield* pluginFiles(plugin.default, fields);
});
