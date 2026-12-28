import { Schema } from "effect";
import { Command } from "effect/ui";

import { ApiFailed, chooseFile, OpenedSchema } from "#/media-notes/index.ts";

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
