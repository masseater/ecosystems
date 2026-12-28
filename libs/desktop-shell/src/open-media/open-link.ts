import { Schema } from "effect";
import { Command } from "effect/ui";

import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import { ApiFailed, openLink } from "#/media-notes/media.ts";

/** @internal */
export class OpenLink extends Command.Service<OpenLink>()("desktop-shell/OpenLink", {
  args: { link: Schema.String },
  success: OpenedSchema,
  error: ApiFailed,
}) {}

/**
 * @hime5 desktop-shell.open-link.layer
 * @internal
 */
export const openingLink = OpenLink.toLayer(({ link }) => openLink(link));
