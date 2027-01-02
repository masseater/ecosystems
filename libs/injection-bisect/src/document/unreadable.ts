import { Array as Arr, String as Str, identity, pipe } from "effect";

import type { Document, Unreadable } from "./parser.ts";

/** @hime5 injection-bisect.unreadable.itself */
const ITSELF = "";

/** @hime5 injection-bisect.unreadable.nul */
const NUL = "\0";

/** @hime5 injection-bisect.unreadable.unreadable-binary */
export const UNREADABLE_BINARY = "binary data";

export const itself = (reason: string): Unreadable => ({ name: ITSELF, reason });

const unreadableIn = ({ unreadable = [] }: Pick<Document, "unreadable">): readonly Unreadable[] =>
  unreadable;

export const withUnreadable =
  (unreadable: readonly Unreadable[]) =>
  (document: Document): Document => {
    if (Arr.isReadonlyArrayEmpty(unreadable)) {
      return document;
    }
    return { ...document, unreadable };
  };

export const isBinary = (text: string): boolean => Str.includes(NUL)(text);

const renamed =
  (name: string, nameOf: (part: string) => string) =>
  (document: Document): readonly Unreadable[] =>
    pipe(
      unreadableIn(document),
      Arr.map((part) => {
        if (part.name === ITSELF) {
          return { name, reason: part.reason };
        }
        return { name: nameOf(part.name), reason: part.reason };
      }),
    );

export const partsInside = (name: string): ((document: Document) => readonly Unreadable[]) =>
  renamed(name, (part) => `${name}/${part}`);

export const called =
  (name: string) =>
  (document: Document): Document =>
    withUnreadable(renamed(name, identity)(document))(document);
