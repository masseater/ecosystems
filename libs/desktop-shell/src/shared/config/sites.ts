import type { Site } from "#/shared/api/index.ts";

export const SITE_NAMES: Readonly<Record<Site, string>> = {
  youtube: "YouTube",
  niconico: "ニコニコ",
  soundcloud: "SoundCloud",
  file: "ファイル",
};
