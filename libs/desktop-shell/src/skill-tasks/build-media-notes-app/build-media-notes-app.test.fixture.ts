import type { useJump } from "@r_masseater/desktop-shell/media-notes";
import type { OpenedSchema } from "@r_masseater/desktop-shell/media-notes/protocol";

type Range = Parameters<ReturnType<typeof useJump>>[0];

/**
 * @hime5 desktop-shell.test.build-media-notes-app.opened
 * @internal
 */
export const OPENED: typeof OpenedSchema.Type = {
  media: { source: { site: "youtube", id: "dQw4w9WgXcQ" }, title: "Song", artist: "Singer" },
  location: "https://youtu.be/dQw4w9WgXcQ",
};

/**
 * @hime5 desktop-shell.test.build-media-notes-app.selected
 * @internal
 */
export const SELECTED: Range = { from: 12, to: 18.5 };

/**
 * @hime5 desktop-shell.test.build-media-notes-app.half-set
 * @internal
 */
export const HALF = 30;

/**
 * @hime5 desktop-shell.test.build-media-notes-app.saved
 * @internal
 */
export const SAVED = { id: "0193b6a2-0000-7000-8000-000000000000", at: 1 };

/**
 * @hime5 desktop-shell.test.build-media-notes-app.refusal-message
 * @internal
 */
export const REFUSAL = "disk full";
