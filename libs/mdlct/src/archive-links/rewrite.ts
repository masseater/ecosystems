import { String as Str } from "effect";

/** @hime5 mdlct.rewrite.regex-special Characters that carry meaning in a regular expression and must be escaped to match a URL literally. */
const SPECIAL = /[.*+?^${}()|[\]\\]/gu;

/** @hime5 mdlct.rewrite.archive-prefix Pattern of the Wayback Machine path in front of an archived URL, so links already pointing at a snapshot are left alone. */
const ARCHIVE_PREFIX = String.raw`web\.archive\.org/web/\d{14}/`;

const escaped = (text: string): string => Str.replaceAll(SPECIAL, String.raw`\$&`)(text);

const bareOccurrences = (url: string): RegExp =>
  new RegExp(`(?<!${ARCHIVE_PREFIX})${escaped(url)}(?=[)>\\s]|$)`, "gmu");

/** @internal */
export const snapshotUrlOf = (url: string, timestamp: string): string =>
  `https://web.archive.org/web/${timestamp}/${url}`;

/** @internal */
export const withSnapshots = (text: string, snapshots: ReadonlyMap<string, string>): string => {
  let current = text;
  for (const [url, snapshot] of snapshots) {
    current = Str.replaceAll(bareOccurrences(url), snapshot)(current);
  }
  return current;
};
