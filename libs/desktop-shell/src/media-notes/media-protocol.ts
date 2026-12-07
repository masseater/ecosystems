import { Schema } from "effect";

/** Where a piece of media comes from: a supported streaming service or a local file. */
export const SiteSchema = Schema.Literals(["youtube", "niconico", "soundcloud", "file"]).annotate({
  identifier: "Site",
});

/** Identifies media by its site and the id on that site. */
export const SourceSchema = Schema.Struct({ site: SiteSchema, id: Schema.NonEmptyString }).annotate(
  { identifier: "Source" },
);

/** Media with its origin, title and artist, as notes refer to it. */
export const MediaSchema = Schema.Struct({
  source: SourceSchema,
  title: Schema.String,
  artist: Schema.String,
}).annotate({ identifier: "Media" });

/** Media the desktop app opened, along with the location it was played from. */
export const OpenedSchema = Schema.Struct({
  media: MediaSchema,
  location: Schema.String,
}).annotate({ identifier: "Opened" });

/** Acknowledgement of a stored note, with its id and the time it was written. */
export const SavedSchema = Schema.Struct({ id: Schema.String, at: Schema.Int }).annotate({
  identifier: "Saved",
});

/** Address and bearer token for reaching the app's local MCP server. */
export const McpAccessSchema = Schema.Struct({ url: Schema.String, token: Schema.String }).annotate(
  { identifier: "McpAccess" },
);

/** A streaming service or local file that media comes from. */
export type Site = typeof SiteSchema.Type;

/** Site and id that identify a piece of media. */
export type Source = typeof SourceSchema.Type;

/** A piece of media with its origin, title and artist. */
export type Media = typeof MediaSchema.Type;

/** Media opened in the app, with where it was loaded from. */
export type Opened = typeof OpenedSchema.Type;

/** Confirmation that a note was stored, with its id and time. */
export type Saved = typeof SavedSchema.Type;

/** Address and token for agents to reach the app's MCP server. */
export type McpAccess = typeof McpAccessSchema.Type;
