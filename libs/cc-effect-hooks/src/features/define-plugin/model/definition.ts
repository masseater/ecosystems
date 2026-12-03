import { Record, Schema, pipe } from "effect";

import { HookInputs } from "#/entities/hook-input/index.ts";

import { ManifestFieldsSchema } from "./manifest.ts";

const TriggerSchema = Schema.Struct({
  timeout: Schema.optionalKey(Schema.Finite),
  tools: Schema.String.pipe(Schema.NonEmptyArray, Schema.optionalKey),
  matcher: Schema.optionalKey(Schema.String),
});

const optionalTrigger = (): Schema.optionalKey<typeof TriggerSchema> =>
  Schema.optionalKey(TriggerSchema);

const TriggersSchema = Schema.Struct(pipe(HookInputs, Record.map(optionalTrigger)));

const HookDataSchema = Schema.Struct({
  entry: Schema.String,
  on: TriggersSchema,
  timeout: Schema.optionalKey(Schema.Finite),
  node: Schema.String.pipe(Schema.Array, Schema.optionalKey),
});

/** The data of a plugin definition that its files come from; the hooks' handlers are dropped. */
export const PluginDataSchema = Schema.Struct({
  entry: Schema.String,
  hooks: HookDataSchema.pipe(Schema.Array, Schema.optionalKey),
  hooksFile: Schema.optionalKey(Schema.String),
  manifest: Schema.optionalKey(ManifestFieldsSchema),
});

/** The data of a plugin definition that its files come from. */
export type PluginData = typeof PluginDataSchema.Type;

/** The data of one hook that its commands come from. */
export type HookData = typeof HookDataSchema.Type;

/** When one hook runs for one event. */
export type TriggerData = typeof TriggerSchema.Type;

/** A plugin definition module, whose default export is the plugin. */
export const PluginModuleSchema = Schema.Struct({ default: PluginDataSchema });
