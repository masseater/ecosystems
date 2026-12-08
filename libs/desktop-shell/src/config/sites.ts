import type { Site } from "#/media-notes/index.ts";

/** @hime5 desktop-shell.sites.site-names Display names of the media sites a note can come from, shown to the user in the app. */
export const SITE_NAMES: Readonly<Record<Site, string>> = {
  youtube: "YouTube",
  niconico: "ニコニコ",
  soundcloud: "SoundCloud",
  file: "ファイル",
};
