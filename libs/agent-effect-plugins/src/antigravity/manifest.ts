import { Schema } from "effect";

/** @hime5 agent-effect-plugins.manifest.schema-url JSON Schema address every Antigravity plugin manifest declares. */
export const MANIFEST_SCHEMA_URL = "https://antigravity.google/schemas/v1/plugin.json";

const OptionalString = Schema.optionalKey(Schema.String);

const Author = Schema.Struct({ name: OptionalString, email: OptionalString, url: OptionalString });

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

export type AntigravityManifest = typeof AntigravityManifestSchema.Type;
