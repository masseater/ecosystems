/** @internal */
export {
  ApiFailed,
  chooseFile,
  mcpAccess,
  openFile,
  openLink,
} from "#/shared/api/media-notes/media.ts";
/** @internal */
export { settled, settledAs } from "#/shared/api/media-notes/settled.ts";
export {
  McpAccessSchema,
  MediaSchema,
  OpenedSchema,
  SavedSchema,
  SiteSchema,
  SourceSchema,
} from "#/shared/api/media-notes/media-protocol.ts";
export type {
  McpAccess,
  Media,
  Opened,
  Saved,
  Site,
  Source,
} from "#/shared/api/media-notes/media-protocol.ts";
