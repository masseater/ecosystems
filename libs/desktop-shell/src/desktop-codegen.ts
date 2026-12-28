import { generates, rust } from "@r_masseater/schema-bindings";

import {
  McpAccessSchema,
  MediaSchema,
  OpenedSchema,
  SavedSchema,
  SiteSchema,
  SourceSchema,
} from "#/media-notes/index.ts";

/**
 * @hime5 desktop-shell.desktop-codegen.command
 * @internal
 */
export const command = generates("codegen", [
  rust({
    output: new URL("../native/media-notes/src/protocol.rs", import.meta.url),
    derive: ["specta::Type", "schemars::JsonSchema"],
    types: {
      McpAccess: McpAccessSchema,
      Media: MediaSchema,
      Opened: OpenedSchema,
      Saved: SavedSchema,
      Site: SiteSchema,
      Source: SourceSchema,
    },
  }),
]);
