import { String as Str } from "effect";

/**
 * Characters that carry meaning in a regular expression and must be escaped to match a URL
 * literally.
 * @hime5 mdlct.rewrite.regex-special
 */
const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

/**
 * Pattern of the Wayback Machine path in front of an archived URL, so links already pointing at a
 * snapshot are left alone.
 * @hime5 mdlct.rewrite.archive-prefix
 */
const ARCHIVE_PREFIX = String.raw`web\.archive\.org/web/\d{14}/`;

/** URL with its regular expression characters escaped so it matches only itself. */
const escaped = (text: string): string => Str.replaceAll(SPECIAL, String.raw`\$&`)(text);

/**
 * Matches a URL where it ends a link or stands alone, but not inside a snapshot URL or as the start
 * of a longer URL.
 */
const bareOccurrences = (url: string): RegExp =>
  new RegExp(`(?<!${ARCHIVE_PREFIX})${escaped(url)}(?=[)>\\s]|$)`, "gmu");

/**
 * Wayback Machine address of a page as captured at the given timestamp.
 * @internal
 */
export const snapshotUrlOf = (url: string, timestamp: string): string =>
  `https://web.archive.org/web/${timestamp}/${url}`;

/**
 * Points every live link in a Markdown text at its archived snapshot.
 * @internal
 */
export const withSnapshots = (text: string, snapshots: ReadonlyMap<string, string>): string => {
  let current = text;
  for (const [url, snapshot] of snapshots) {
    current = Str.replaceAll(bareOccurrences(url), snapshot)(current);
  }
  return current;
};
