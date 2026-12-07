import { Array as Arr, String as Str, pipe } from "effect";

import type { Document, Unreadable } from "./parser.ts";

/**
 * Name an unreadable entry gets when the whole document, not a part inside it, could not be read.
 * @hime5 injection-bisect.unreadable.itself
 */
const ITSELF = "";

/**
 * Zero byte whose presence marks text as binary rather than readable.
 * @hime5 injection-bisect.unreadable.nul
 */
const NUL = "\0";

/**
 * Reason given when content is skipped because it is binary.
 * @hime5 injection-bisect.unreadable.binary
 */
export const BINARY = "binary data";

/** Records that the whole document could not be read, with the reason. */
export const itself = (reason: string): Unreadable => ({ name: ITSELF, reason });

/** Lists the parts a document could not read, empty when there are none. */
const unreadableIn = ({ unreadable = [] }: Pick<Document, "unreadable">): readonly Unreadable[] =>
  unreadable;

/**
 * Attaches the parts that could not be read to a document, leaving it unchanged when there are
 * none.
 */
export const withUnreadable =
  (unreadable: readonly Unreadable[]) =>
  (document: Document): Document => {
    if (Arr.isReadonlyArrayEmpty(unreadable)) {
      return document;
    }
    return { ...document, unreadable };
  };

/** Tells binary content from text by looking for a zero byte. */
export const isBinary = (text: string): boolean => Str.includes(NUL)(text);

/** Joins a container name and an inner part into the path reported for it. */
const pathIn = (name: string, part: string): string => {
  if (part === ITSELF) {
    return name;
  }
  return `${name}/${part}`;
};

/**
 * Reports the unreadable parts of a nested document under the path of the container that held it.
 */
export const partsInside =
  (name: string) =>
  (document: Document): readonly Unreadable[] =>
    pipe(
      unreadableIn(document),
      Arr.map((part) => ({ name: pathIn(name, part.name), reason: part.reason })),
    );

/** Gives an unreadable entry for the whole document the document's own name. */
const nameOr = (name: string, part: string): string => {
  if (part === ITSELF) {
    return name;
  }
  return part;
};

/**
 * Names the unreadable entries of a document after the document, so a failure of the whole file is
 * reported by its file name.
 */
export const called =
  (name: string) =>
  (document: Document): Document =>
    withUnreadable(
      pipe(
        unreadableIn(document),
        Arr.map((part) => ({ name: nameOr(name, part.name), reason: part.reason })),
      ),
    )(document);
