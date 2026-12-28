import { Schema } from "effect";
import { Command } from "effect/ui";

import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import { ApiFailed, chooseFile } from "#/media-notes/media.ts";

/** @internal */
export class ChooseFile extends Command.Service<ChooseFile>()("desktop-shell/ChooseFile", {
  success: Schema.Option(OpenedSchema),
  error: ApiFailed,
}) {}

/**
 * @hime5 desktop-shell.choose-file.layer
 * @internal
 */
export const choosingFile = ChooseFile.toLayer(() => chooseFile);
