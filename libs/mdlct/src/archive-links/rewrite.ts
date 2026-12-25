import { withoutPrefix } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import { linksOf, needsArchive, readMarkdown } from "#/skill/index.ts";
import type { FoundLink } from "#/skill/index.ts";

/** @hime5 mdlct.rewrite.start */
const START = 0;

/** @hime5 mdlct.rewrite.byte-order-mark */
const BYTE_ORDER_MARK = "\uFEFF";

/** @internal */
export const snapshotUrlOf = (url: string, timestamp: string): string =>
  `https://web.archive.org/web/${timestamp}/${url}`;

const unarchivedIn = (body: string): readonly FoundLink[] =>
  pipe(
    linksOf(readMarkdown(body)),
    Arr.filter(({ url }) => needsArchive(url)),
  );

/** @internal */
export const unarchivedUrlsIn = (text: string): readonly string[] =>
  pipe(
    unarchivedIn(text),
    Arr.map(({ url }) => url),
  );

const withSnapshot =
  (timestamps: ReadonlyMap<string, string>) =>
  (body: string, { url, destination }: FoundLink): string =>
    pipe(
      Option.fromUndefinedOr(timestamps.get(url)),
      Option.map((timestamp) => {
        const before = Str.slice(START, destination)(body);
        return `${before}${snapshotUrlOf(Str.slice(destination)(body), timestamp)}`;
      }),
      Option.getOrElse(() => body),
    );

/** @internal */
export const withSnapshots = (text: string, timestamps: ReadonlyMap<string, string>): string => {
  const body = withoutPrefix(BYTE_ORDER_MARK)(text);
  const mark = Str.slice(START, text.length - body.length)(text);
  const links = pipe(
    unarchivedIn(body),
    Arr.dedupeWith((left, right) => left.destination === right.destination),
    Arr.sortWith(({ destination }) => destination, Order.flip(Order.Number)),
  );
  return `${mark}${Arr.reduce(links, body, withSnapshot(timestamps))}`;
};
