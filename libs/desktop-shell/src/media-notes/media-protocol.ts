import { Schema } from "effect";

/** @hime5 desktop-shell.media-protocol.site-schema */
export const SiteSchema = Schema.Literals(["youtube", "niconico", "soundcloud", "file"]).annotate({
  identifier: "Site",
});

/** @hime5 desktop-shell.media-protocol.source-schema */
export const SourceSchema = Schema.Struct({ site: SiteSchema, id: Schema.NonEmptyString }).annotate(
  { identifier: "Source" },
);

/** @hime5 desktop-shell.media-protocol.media-schema */
export const MediaSchema = Schema.Struct({
  source: SourceSchema,
  title: Schema.String,
  artist: Schema.String,
}).annotate({ identifier: "Media" });

/** @hime5 desktop-shell.media-protocol.opened-schema */
export const OpenedSchema = Schema.Struct({
  media: MediaSchema,
  location: Schema.String,
}).annotate({ identifier: "Opened" });

/** @hime5 desktop-shell.media-protocol.saved-schema */
export const SavedSchema = Schema.Struct({ id: Schema.String, at: Schema.Int }).annotate({
  identifier: "Saved",
});

/** @hime5 desktop-shell.media-protocol.mcp-access-schema */
export const McpAccessSchema = Schema.Struct({ url: Schema.String, token: Schema.String }).annotate(
  { identifier: "McpAccess" },
);

export type Site = typeof SiteSchema.Type;

export type Source = typeof SourceSchema.Type;

export type Media = typeof MediaSchema.Type;

export type Opened = typeof OpenedSchema.Type;

export type Saved = typeof SavedSchema.Type;

export type McpAccess = typeof McpAccessSchema.Type;
