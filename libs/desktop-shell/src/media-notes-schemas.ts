import { ApiFailed, OpenedSchema, SavedSchema, SourceSchema } from "#/media-notes/index.ts";
import { MediaNotesMessage } from "#/notes/index.ts";
import { RangeSchema } from "#/select-range/index.ts";

/** @stability experimental */
export const sourceSchema = (): typeof SourceSchema => SourceSchema;

/** @stability experimental */
export const openedSchema = (): typeof OpenedSchema => OpenedSchema;

/** @stability experimental */
export const rangeSchema = (): typeof RangeSchema => RangeSchema;

/** @stability experimental */
export const savedSchema = (): typeof SavedSchema => SavedSchema;

/** @stability experimental */
export const apiFailed = (): typeof ApiFailed => ApiFailed;

/** @stability experimental */
export const mediaNotesMessage = (): typeof MediaNotesMessage => MediaNotesMessage;
