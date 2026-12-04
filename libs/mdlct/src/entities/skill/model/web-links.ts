const WEB = /^https?:\/\//iu;
const GITHUB = /^https:\/\/(?:github\.com|raw\.githubusercontent\.com|gist\.github\.com)\//u;
const ARCHIVED = /^https:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\//u;

/** @internal */
export const isWebUrl = (url: string): boolean => WEB.test(url);

/** @internal */
export const isGithubUrl = (url: string): boolean => GITHUB.test(url);

/** @internal */
export const isArchivedUrl = (url: string): boolean => ARCHIVED.test(url);

/** @internal */
export const needsArchive = (url: string): boolean =>
  isWebUrl(url) && !isGithubUrl(url) && !isArchivedUrl(url);
