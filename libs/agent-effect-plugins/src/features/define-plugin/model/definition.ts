import { Record, Schema, pipe } from "effect";

import { HookInputs } from "#/entities/claude/index.ts";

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
  command: Schema.String.pipe(Schema.NonEmptyArray, Schema.optionalKey),
  async: Schema.optionalKey(Schema.Boolean),
});

export const PluginDataSchema = Schema.Struct({
  entry: Schema.String,
  hooks: HookDataSchema.pipe(Schema.Array, Schema.optionalKey),
  hooksFile: Schema.optionalKey(Schema.String),
  modules: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  installDependencies: Schema.optionalKey(Schema.Boolean),
  manifest: Schema.optionalKey(ManifestFieldsSchema),
});

export type PluginData = typeof PluginDataSchema.Type;

export type HookData = typeof HookDataSchema.Type;

export type TriggerData = typeof TriggerSchema.Type;

export const PluginModuleSchema = Schema.Struct({ plugin: PluginDataSchema });
