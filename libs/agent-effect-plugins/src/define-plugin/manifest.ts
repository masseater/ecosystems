import { Schema } from "effect";

const OptionalString = Schema.optionalKey(Schema.String);

const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

const OptionalFinite = Schema.optionalKey(Schema.Finite);

const DefaultValue = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Array(Schema.String),
]);

export const UserConfigOptionSchema = Schema.Struct({
  type: Schema.Literals(["string", "number", "boolean", "directory", "file"]),
  title: Schema.String,
  description: Schema.String,
  required: OptionalBoolean,
  default: DefaultValue.pipe(Schema.optionalKey),
  options: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  multiple: OptionalBoolean,
  sensitive: OptionalBoolean,
  min: OptionalFinite,
  max: OptionalFinite,
});

export type UserConfigOption = typeof UserConfigOptionSchema.Type;

const Author = Schema.Struct({ name: Schema.String, email: OptionalString, url: OptionalString });

/** @hime5 agent-effect-plugins.manifest.manifest-fields Optional plugin metadata a definition may give, shared by the definition schema and the Claude Code manifest. */
const manifestFields = {
  author: Author.pipe(Schema.optionalKey),
  homepage: OptionalString,
  repository: OptionalString,
  license: OptionalString,
  keywords: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  types: OptionalString,
  userConfig: Schema.Record(Schema.String, UserConfigOptionSchema).pipe(Schema.optionalKey),
  mcpServers: Schema.Record(Schema.String, Schema.Unknown).pipe(Schema.optionalKey),
};

export const ManifestFieldsSchema = Schema.Struct(manifestFields);

export type ManifestFields = typeof ManifestFieldsSchema.Type;

export const PluginManifestSchema = Schema.Struct({
  name: Schema.String,
  description: OptionalString,
  version: OptionalString,
  ...manifestFields,
  hooks: OptionalString,
});

export type PluginManifest = typeof PluginManifestSchema.Type;

const CommandHook = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  args: Schema.Array(Schema.String),
  timeout: OptionalFinite,
  async: Schema.optionalKey(Schema.Literal(true)),
});

const HookGroupSchema = Schema.Struct({
  matcher: OptionalString,
  hooks: Schema.Array(CommandHook),
});

export const HooksFileSchema = Schema.Struct({
  modules: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  hooks: Schema.Record(Schema.String, Schema.Array(HookGroupSchema)),
});

export type HooksFile = typeof HooksFileSchema.Type;

export type HookGroup = typeof HookGroupSchema.Type;
