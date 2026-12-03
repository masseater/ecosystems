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

/** A value the user is asked for when they enable the plugin. */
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

/** A value the user is asked for when they enable the plugin. */
export type UserConfigOption = typeof UserConfigOptionSchema.Type;

const Author = Schema.Struct({ name: Schema.String, email: OptionalString, url: OptionalString });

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

/** The fields of plugin.json that a plugin definition writes by hand. */
export const ManifestFieldsSchema = Schema.Struct(manifestFields);

/** The fields of plugin.json that a plugin definition writes by hand. */
export type ManifestFields = typeof ManifestFieldsSchema.Type;

/** `.claude-plugin/plugin.json`. Claude Code takes the commit as the version, so it has none. */
export const PluginManifestSchema = Schema.Struct({
  name: Schema.String,
  description: OptionalString,
  ...manifestFields,
  hooks: OptionalString,
});

/** `.claude-plugin/plugin.json`. */
export type PluginManifest = typeof PluginManifestSchema.Type;

const CommandHook = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  args: Schema.Array(Schema.String),
  timeout: OptionalFinite,
});

const HookGroupSchema = Schema.Struct({
  matcher: OptionalString,
  hooks: Schema.Array(CommandHook),
});

/** A hooks file: the command hooks of each event. */
export const HooksFileSchema = Schema.Struct({
  hooks: Schema.Record(Schema.String, Schema.Array(HookGroupSchema)),
});

/** A hooks file. */
export type HooksFile = typeof HooksFileSchema.Type;

/** One group of a hooks file: a matcher and its commands. */
export type HookGroup = typeof HookGroupSchema.Type;
