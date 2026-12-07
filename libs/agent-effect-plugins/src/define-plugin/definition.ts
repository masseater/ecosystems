import { Record, Schema, pipe } from "effect";

import { HookInputs } from "#/claude/index.ts";

import { ManifestFieldsSchema } from "./manifest.ts";

/** How one hook event fires a hook: its timeout and the tools or raw matcher it is limited to. */
const TriggerSchema = Schema.Struct({
  timeout: Schema.optionalKey(Schema.Finite),
  tools: Schema.String.pipe(Schema.NonEmptyArray, Schema.optionalKey),
  matcher: Schema.optionalKey(Schema.String),
});

/** Makes an event trigger optional, so a hook lists only the events it handles. */
const optionalTrigger = (): Schema.optionalKey<typeof TriggerSchema> =>
  Schema.optionalKey(TriggerSchema);

/** Triggers of a hook keyed by every known hook event, each optional. */
const TriggersSchema = Schema.Struct(pipe(HookInputs, Record.map(optionalTrigger)));

/**
 * Hook as stored in a plugin definition: its entry module, events, timeout, Node flags, command and
 * background flag.
 */
const HookDataSchema = Schema.Struct({
  entry: Schema.String,
  on: TriggersSchema,
  timeout: Schema.optionalKey(Schema.Finite),
  node: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  command: Schema.String.pipe(Schema.NonEmptyArray, Schema.optionalKey),
  async: Schema.optionalKey(Schema.Boolean),
});

/** Decoded form of a plugin definition that the file generators read. */
export const PluginDataSchema = Schema.Struct({
  entry: Schema.String,
  hooks: HookDataSchema.pipe(Schema.Array, Schema.optionalKey),
  hooksFile: Schema.optionalKey(Schema.String),
  modules: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  installDependencies: Schema.optionalKey(Schema.Boolean),
  manifest: Schema.optionalKey(ManifestFieldsSchema),
});

/** Decoded plugin definition the generators work from. */
export type PluginData = typeof PluginDataSchema.Type;

/** Decoded hook of a plugin definition. */
export type HookData = typeof HookDataSchema.Type;

/** Decoded trigger of one hook event. */
export type TriggerData = typeof TriggerSchema.Type;

/** Shape a plugin.ts module must export: the plugin definition under its export name. */
export const PluginModuleSchema = Schema.Struct({ plugin: PluginDataSchema });
