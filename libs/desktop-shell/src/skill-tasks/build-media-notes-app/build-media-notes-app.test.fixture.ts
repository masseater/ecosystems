import type { openedSchema, rangeSchema } from "@r_masseater/desktop-shell/media-notes";

/**
 * @hime5 desktop-shell.test.build-media-notes-app.opened
 * @internal
 */
export const OPENED: ReturnType<typeof openedSchema>["Type"] = {
  media: { source: { site: "youtube", id: "dQw4w9WgXcQ" }, title: "Song", artist: "Singer" },
  location: "https://youtu.be/dQw4w9WgXcQ",
};

/**
 * @hime5 desktop-shell.test.build-media-notes-app.selected
 * @internal
 */
export const SELECTED: ReturnType<typeof rangeSchema>["Type"] = { from: 12, to: 18.5 };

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
