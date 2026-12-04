import {
  Array as Arr,
  Effect,
  Number as Num,
  Option,
  Record,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { HookInputs } from "#/entities/hook/index.ts";
import type { HookEvent, AnyHook } from "#/entities/hook/index.ts";

import { PluginModuleSchema } from "./definition.ts";
import type { HookData, PluginData, TriggerData } from "./definition.ts";
import { INSTALL_DEPS_FILE, INSTALL_DEPS_SCRIPT } from "./install-deps.ts";
import { formatted } from "./layout.ts";
import { HooksFileSchema, PluginManifestSchema } from "./manifest.ts";
import type { HookGroup, HooksFile, ManifestFields, PluginManifest } from "./manifest.ts";

export const DEFAULT_HOOKS_FILE = "hooks/hooks.json";

const MANIFEST_FILE = ".claude-plugin/plugin.json";
const PLUGIN_ROOT = `\${CLAUDE_PLUGIN_ROOT}`;
const INDENT = 2;
const INSTALL_TIMEOUT = 120;
const HOOKS_DIR = "hooks/";
const HOOKS_DIR_LENGTH = Str.length(HOOKS_DIR);
const INSTALLER = `${PLUGIN_ROOT}/${INSTALL_DEPS_FILE}`;
const REGEX_SPECIAL = /[$()*+.?[\\\]^{|}]/gu;

export type PluginDefinition = Readonly<{
  entry: string;
  hooks?: readonly AnyHook[];

  hooksFile?: string;
  installDependencies?: boolean;
  manifest?: ManifestFields;
}>;

export const definePlugin = (plugin: PluginDefinition): PluginDefinition => plugin;

const taggedError = Schema.TaggedError;

export class HookOutsidePlugin extends taggedError<
  HookOutsidePlugin,
  { readonly brand: unique symbol }
>()("HookOutsidePlugin", { hook: Schema.String, root: Schema.String }) {}

export type PluginFile = Readonly<{ path: string; text: string }>;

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

type Command = Readonly<{
  command: string;
  args: readonly string[];
  timeout: Option.Option<number>;
}>;

const timeoutOf = (hook: HookData, trigger: TriggerData): Option.Option<number> =>
  Option.firstSomeOf([
    Option.fromUndefinedOr(trigger.timeout),
    Option.fromUndefinedOr(hook.timeout),
  ]);

const nodeCommand = (hook: HookData, module: string, timeout: Option.Option<number>): Command => ({
  command: "node",
  args: [...(hook.node ?? []), `${PLUGIN_ROOT}/${module}`],
  timeout,
});

const fromHooksDir = (module: string): string =>
  pipe(
    Option.liftPredicate(module, Str.startsWith(HOOKS_DIR)),
    Option.map(Str.slice(HOOKS_DIR_LENGTH)),
    Option.getOrElse(() => `../${module}`),
  );

const sessionStartTimeout = (timeout: Option.Option<number>): Option.Option<number> =>
  Option.some(
    pipe(
      timeout,
      Option.getOrElse(() => INSTALL_TIMEOUT),
      Num.max(INSTALL_TIMEOUT),
    ),
  );

const installerCommand =
  (event: HookEvent, hook: HookData, module: string) =>
  (timeout: Option.Option<number>): Command => ({
    command: "sh",
    args: [INSTALLER, fromHooksDir(module), ...(hook.node ?? [])],
    timeout: pipe(
      Option.liftPredicate(event, (name) => name === "SessionStart"),
      Option.match({ onNone: () => timeout, onSome: () => sessionStartTimeout(timeout) }),
    ),
  });

const groupOf = (trigger: TriggerData, { command, args, timeout }: Command): HookGroup => {
  const entry = {
    type: "command" as const,
    command,
    args,
    ...Option.match(timeout, { onNone: () => ({}), onSome: (seconds) => ({ timeout: seconds }) }),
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
      const command = pipe(
        Option.liftPredicate(installs, Boolean),
        Option.match({
          onNone: () => nodeCommand(hook, module, timeout),
          onSome: () => installerCommand(event, hook, module)(timeout),
        }),
      );
      return [event, groupOf(trigger, command)];
    }),
  );
});

const startsSession = (hooks: readonly HookData[]): boolean =>
  pipe(
    hooks,
    Arr.some((hook) => Option.isSome(Option.fromUndefinedOr(hook.on.SessionStart))),
  );

const installOnly = (
  installs: boolean,
  hooks: readonly HookData[],
): readonly (readonly [string, HookGroup])[] =>
  pipe(
    Option.liftPredicate(installs, (value) => value && !startsSession(hooks)),
    Option.map((): readonly [string, HookGroup] => [
      "SessionStart",
      { hooks: [{ type: "command", command: "sh", args: [INSTALLER], timeout: INSTALL_TIMEOUT }] },
    ]),
    Option.toArray,
  );

const hooksFileOf = Effect.fn("hooksFileOf")(function* hooksFileOf(
  root: string,
  installs: boolean,
  hooks: readonly HookData[],
) {
  const entries = yield* Effect.forEach(hooks, (hook) => groupsOf(root, installs, hook), {
    concurrency: 1,
  });
  return pipe(
    [installOnly(installs, hooks), ...entries],
    Arr.flatten,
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
  installs: boolean,
  hooks: Arr.NonEmptyReadonlyArray<HookData>,
) {
  const file = yield* hooksFileOf(root, installs, hooks);
  return yield* encodeHooks(file).pipe(Effect.orDie);
});

export const pluginFiles = Effect.fn("pluginFiles")(function* pluginFiles(
  plugin: PluginData,
  fields: PackageFields,
) {
  const hooks = Option.liftPredicate(plugin.hooks ?? [], Arr.isReadonlyArrayNonEmpty);
  const installs = plugin.installDependencies === true;
  const hooksPath = plugin.hooksFile ?? DEFAULT_HOOKS_FILE;
  const named = pipe(
    hooks,
    Option.map(() => hooksPath),
    Option.filter((path) => path !== DEFAULT_HOOKS_FILE),
  );
  const manifest = yield* encodeManifest(manifestOf(plugin, fields, named)).pipe(Effect.orDie);
  const hooksText = yield* pipe(
    hooks,
    Option.map((list) => hooksFileTextOf(rootOf(plugin.entry), installs, list)),
    Effect.transposeOption,
  );
  return [
    { path: MANIFEST_FILE, text: `${formatted(manifest)}\n` },
    ...Option.match(hooksText, {
      onNone: (): readonly PluginFile[] => [],
      onSome: (text): readonly PluginFile[] => [{ path: hooksPath, text: `${formatted(text)}\n` }],
    }),
    ...pipe(
      Option.liftPredicate(installs, Boolean),
      Option.map((): PluginFile => ({ path: INSTALL_DEPS_FILE, text: INSTALL_DEPS_SCRIPT })),
      Option.toArray,
    ),
  ];
});

const decodeModule = Schema.decodeUnknownEffect(PluginModuleSchema);

export const moduleFiles = Effect.fn("moduleFiles")(function* moduleFiles(
  loaded: unknown,
  fields: PackageFields,
) {
  const plugin = yield* decodeModule(loaded);
  return yield* pluginFiles(plugin.plugin, fields);
});
