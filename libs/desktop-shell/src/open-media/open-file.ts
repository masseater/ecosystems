import { Schema } from "effect";
import { Command } from "effect/ui";

import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import { ApiFailed, openFile } from "#/media-notes/media.ts";

/** @internal */
export class OpenFile extends Command.Service<OpenFile>()("desktop-shell/OpenFile", {
  args: { path: Schema.String },
  success: OpenedSchema,
  error: ApiFailed,
}) {}

/**
 * @hime5 desktop-shell.open-file.layer
 * @internal
 */
export const openingFile = OpenFile.toLayer(({ path }) => openFile(path));
