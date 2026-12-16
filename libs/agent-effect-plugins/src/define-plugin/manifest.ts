import { Schema } from "effect";

/** @hime5 agent-effect-plugins.manifest.optional-string */
const OptionalString = Schema.optionalKey(Schema.String);

/** @hime5 agent-effect-plugins.manifest.optional-boolean */
const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

/** @hime5 agent-effect-plugins.manifest.optional-finite */
const OptionalFinite = Schema.optionalKey(Schema.Finite);

/** @hime5 agent-effect-plugins.manifest.default-value */
const DefaultValue = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Array(Schema.String),
]);

/** @hime5 agent-effect-plugins.manifest.user-config-option-schema */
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

/** @hime5 agent-effect-plugins.manifest.author */
const Author = Schema.Struct({ name: Schema.String, email: OptionalString, url: OptionalString });

/** @hime5 agent-effect-plugins.manifest.dependency */
const Dependency = Schema.Union([
  Schema.String,
  Schema.Struct({ name: Schema.String, version: OptionalString, marketplace: OptionalString }),
]);

/** @hime5 agent-effect-plugins.manifest.manifest-fields */
const manifestFields = {
  author: Author.pipe(Schema.optionalKey),
  homepage: OptionalString,
  repository: OptionalString,
  license: OptionalString,
  keywords: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  types: OptionalString,
  userConfig: Schema.Record(Schema.String, UserConfigOptionSchema).pipe(Schema.optionalKey),
  mcpServers: Schema.Record(Schema.String, Schema.Unknown).pipe(Schema.optionalKey),
  dependencies: Dependency.pipe(Schema.Array, Schema.optionalKey),
};

/** @hime5 agent-effect-plugins.manifest.manifest-fields-schema */
export const ManifestFieldsSchema = Schema.Struct(manifestFields);

export type ManifestFields = typeof ManifestFieldsSchema.Type;

/** @hime5 agent-effect-plugins.manifest.plugin-manifest-schema */
export const PluginManifestSchema = Schema.Struct({
  name: Schema.String,
  description: OptionalString,
  version: OptionalString,
  ...manifestFields,
  hooks: OptionalString,
});

export type PluginManifest = typeof PluginManifestSchema.Type;

/** @hime5 agent-effect-plugins.manifest.command-hook */
const CommandHook = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  args: Schema.Array(Schema.String),
  timeout: OptionalFinite,
  async: Schema.optionalKey(Schema.Literal(true)),
});

/** @hime5 agent-effect-plugins.manifest.hook-group-schema */
const HookGroupSchema = Schema.Struct({
  matcher: OptionalString,
  hooks: Schema.Array(CommandHook),
});

/** @hime5 agent-effect-plugins.manifest.hooks-file-schema */
export const HooksFileSchema = Schema.Struct({
  modules: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  hooks: Schema.Record(Schema.String, Schema.Array(HookGroupSchema)),
});

export type HooksFile = typeof HooksFileSchema.Type;

export type HookGroup = typeof HookGroupSchema.Type;
