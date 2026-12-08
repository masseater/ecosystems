import { Schema } from "effect";

/**
 * JSON Schema address every Antigravity plugin manifest declares.
 * @hime5 agent-effect-plugins.manifest.schema-url
 */
export const MANIFEST_SCHEMA_URL = "https://antigravity.google/schemas/v1/plugin.json";

/** Text field a plugin manifest may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Who wrote a plugin, with optional name, email and web address. */
const Author = Schema.Struct({ name: OptionalString, email: OptionalString, url: OptionalString });

/** Plugin manifest Antigravity reads, naming and describing the plugin. */
export const AntigravityManifestSchema = Schema.Struct({
  $schema: Schema.Literal(MANIFEST_SCHEMA_URL),
  name: Schema.String,
  description: OptionalString,
  version: OptionalString,
  author: Author.pipe(Schema.optionalKey),
  homepage: OptionalString,
  repository: OptionalString,
  license: OptionalString,
  keywords: Schema.String.pipe(Schema.Array, Schema.optionalKey),
});

/** Decoded Antigravity plugin manifest. */
export type AntigravityManifest = typeof AntigravityManifestSchema.Type;
