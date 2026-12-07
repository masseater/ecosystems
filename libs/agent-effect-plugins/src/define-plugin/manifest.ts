import { Schema } from "effect";

/** Text field a manifest may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Flag a manifest may leave out. */
const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

/** Finite numeric field a manifest may leave out. */
const OptionalFinite = Schema.optionalKey(Schema.Finite);

/** Values a user setting may default to: text, a number, a flag or a list of text. */
const DefaultValue = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Array(Schema.String),
]);

/** Setting a plugin asks its user for at install time, with its kind, label, default and limits. */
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

/** Setting a plugin asks its user for, as decoded. */
export type UserConfigOption = typeof UserConfigOptionSchema.Type;

/** Person credited for a plugin, with optional contact details. */
const Author = Schema.Struct({ name: Schema.String, email: OptionalString, url: OptionalString });

/**
 * Optional plugin metadata a definition may give, shared by the definition schema and the Claude
 * Code manifest.
 * @hime5 agent-effect-plugins.manifest.manifest-fields
 */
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

/**
 * Optional plugin metadata a definition may set, such as author, license, user settings and MCP
 * servers.
 */
export const ManifestFieldsSchema = Schema.Struct(manifestFields);

/** Optional plugin metadata a definition may set, as decoded. */
export type ManifestFields = typeof ManifestFieldsSchema.Type;

/**
 * Claude Code plugin manifest written to the plugin folder, including where its hooks file lives.
 */
export const PluginManifestSchema = Schema.Struct({
  name: Schema.String,
  description: OptionalString,
  ...manifestFields,
  hooks: OptionalString,
});

/** Claude Code plugin manifest as written. */
export type PluginManifest = typeof PluginManifestSchema.Type;

/**
 * Hook handler entry that runs a program with arguments, an optional timeout and an optional
 * background flag.
 */
const CommandHook = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  args: Schema.Array(Schema.String),
  timeout: OptionalFinite,
  async: Schema.optionalKey(Schema.Literal(true)),
});

/** Handlers registered for one event, optionally limited to tools the matcher selects. */
const HookGroupSchema = Schema.Struct({
  matcher: OptionalString,
  hooks: Schema.Array(CommandHook),
});

/** Claude Code hooks file: modules loaded in process and hook groups keyed by event. */
export const HooksFileSchema = Schema.Struct({
  modules: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  hooks: Schema.Record(Schema.String, Schema.Array(HookGroupSchema)),
});

/** Claude Code hooks file as written. */
export type HooksFile = typeof HooksFileSchema.Type;

/** Handlers registered for one event with an optional matcher, as written. */
export type HookGroup = typeof HookGroupSchema.Type;
