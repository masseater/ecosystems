/** @internal */
export const WEB_URL = /^https?:\/\//iu;

/** @internal */
export const GITHUB_URL =
  /^https:\/\/(?:github\.com|raw\.githubusercontent\.com|gist\.github\.com)\//u;

/** @internal */
export const ARCHIVED_URL = /^https:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\//u;

/** @internal */
export const needsArchive = (url: string): boolean =>
  WEB_URL.test(url) && !GITHUB_URL.test(url) && !ARCHIVED_URL.test(url);
