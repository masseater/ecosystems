import type { Site } from "#/media-notes/index.ts";

/**
 * Display names of the media sites a note can come from, shown to the user in the app.
 * @hime5 desktop-shell.sites.site-names
 */
export const SITE_NAMES: Readonly<Record<Site, string>> = {
  youtube: "YouTube",
  niconico: "ニコニコ",
  soundcloud: "SoundCloud",
  file: "ファイル",
};
