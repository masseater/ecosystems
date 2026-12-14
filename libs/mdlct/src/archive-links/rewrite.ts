import { String as Str } from "effect";

/** @hime5 mdlct.rewrite.archive-prefix */
const ARCHIVE_PREFIX = String.raw`web\.archive\.org/web/\d{14}/`;

const bareOccurrences = (url: string): RegExp =>
  new RegExp(`(?<!${ARCHIVE_PREFIX})${RegExp.escape(url)}(?=[)>\\s]|$)`, "gmu");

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
