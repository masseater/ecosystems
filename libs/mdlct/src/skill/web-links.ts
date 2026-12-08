/**
 * Matches links that go to the web over HTTP or HTTPS.
 * @internal
 * @hime5 mdlct.web-links.web-url
 */
export const WEB_URL = /^https?:\/\//iu;

/**
 * Matches links to GitHub, which keeps its own history and so needs no archived copy.
 * @internal
 * @hime5 mdlct.web-links.github-url
 */
export const GITHUB_URL =
  /^https:\/\/(?:github\.com|raw\.githubusercontent\.com|gist\.github\.com)\//u;

/**
 * Matches links that already point to a dated Wayback Machine snapshot.
 * @internal
 * @hime5 mdlct.web-links.archived-url
 */
export const ARCHIVED_URL = /^https:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\//u;

/**
 * Tells whether a web link should be replaced by an archived copy so it keeps working if the page
 * changes or disappears.
 * @internal
 */
export const needsArchive = (url: string): boolean =>
  WEB_URL.test(url) && !GITHUB_URL.test(url) && !ARCHIVED_URL.test(url);
