import { Schema } from "effect";
import { Command } from "effect/ui";

import { ApiFailed, OpenedSchema, openFile } from "#/media-notes/index.ts";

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
