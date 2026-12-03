import type { Site } from "#/shared/api/media-notes/index.ts";

export const SITE_NAMES: Readonly<Record<Site, string>> = {
  youtube: "YouTube",
  niconico: "ニコニコ",
  soundcloud: "SoundCloud",
  file: "ファイル",
};
