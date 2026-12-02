import type { Site } from "#/shared/api/media-protocol.ts";

export const SITE_NAMES: Readonly<Record<Site, string>> = {
  youtube: "YouTube",
  niconico: "ニコニコ",
  soundcloud: "SoundCloud",
  file: "ファイル",
};
