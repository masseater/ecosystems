import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { escapeText } from "entities/escape";

import type { Document, Reader, Span, Unreadable } from "#/document/index.ts";
import { partsInside, withUnreadable } from "#/document/index.ts";

import { emailOf, emailReader, looksLikeEmail } from "./email.ts";

/** @hime5 injection-bisect.mbox.separator */
const SEPARATOR = /^From .*\r?\n/mu;

/** @hime5 injection-bisect.mbox.separators */
const SEPARATORS = /^From .*\r?\n/gmu;

/** @hime5 injection-bisect.mbox.from-escape */
const ESCAPE = /^>(?=>*From )/gmu;

/** @hime5 injection-bisect.mbox.from-line */
const FROM_LINE = "From ";

/** @hime5 injection-bisect.mbox.start */
const START = 0;

/** @hime5 injection-bisect.mbox.numbered-from */
const NUMBERED_FROM = 1;

/** @hime5 injection-bisect.mbox.encoder */
const encoder = new TextEncoder();

/** @hime5 injection-bisect.mbox.latin1 */
const latin1 = new TextDecoder("latin1");

/** @hime5 injection-bisect.mbox.message */
interface Message {
  readonly html: readonly string[];
  readonly unreadable: readonly Unreadable[];
}

const htmlOf = ({ text, format }: Document): string => {
  if (format === "html") {
    return text;
  }
  return pipe(
    text,
    Str.split("\n"),
    Arr.map((line) => `<p>${escapeText(line)}</p>`),
    Arr.join("\n"),
  );
};

const spansOf = (head: string): readonly Span[] => {
  const separators = Array.from(Str.matchAll(SEPARATORS)(head), (match) => {
    const [line] = match;
    const start = match.index ?? START;
    return { start, end: start + line.length };
  });
  const starts = pipe(
    separators,
    Arr.map(({ end }) => end),
  );
  const ends = pipe(
    separators,
    Arr.map(({ start }) => start),
  );
  return pipe(
    Arr.zip([START, ...starts], [...ends, head.length]),
    Arr.map(([start, end]) => ({ start, end })),
    Arr.filter(({ start, end }) => pipe(head, Str.slice(start, end), Str.trim) !== ""),
  );
};

const messagesOf = (bytes: Uint8Array): readonly Uint8Array[] => {
  const head = latin1.decode(bytes);
  return pipe(
    spansOf(head),
    Arr.map(({ start, end }) => {
      const escaped = Str.matchAll(ESCAPE)(Str.slice(start, end)(head));
      const escapes = new Set(Array.from(escaped, (match) => match.index ?? START));
      return bytes.subarray(start, end).filter((_byte, at) => !escapes.has(at));
    }),
  );
};

const looksLikeMbox = (bytes: Uint8Array): boolean => {
  const head = latin1.decode(bytes);
  return (
    Str.startsWith(FROM_LINE)(head) &&
    looksLikeEmail(encoder.encode(Str.replace(SEPARATOR, "")(head)))
  );
};

const messageOf = (bytes: Uint8Array, index: number): Effect.Effect<Message> => {
  const name = `message ${index + NUMBERED_FROM}`;
  return emailOf(bytes).pipe(
    Effect.map((document) => ({
      html: [htmlOf(document)],
      unreadable: partsInside(name)(document),
    })),
    Effect.catchTag("ReadError", ({ reason }) =>
      Effect.succeed<Message>({ html: [], unreadable: [{ name, reason }] }),
    ),
  );
};

/** @hime5 injection-bisect.mbox.reader */
export const mboxReader: Reader = {
  format: "mbox",
  extensions: [".mbox", ".mbx"],
  accepts: looksLikeMbox,
  read: (bytes) =>
    Effect.forEach(messagesOf(bytes), messageOf, { concurrency: 1 }).pipe(
      Effect.map((messages) => {
        const unreadable = pipe(
          messages,
          Arr.flatMap((message) => message.unreadable),
        );
        return withUnreadable(unreadable)({
          text: pipe(
            messages,
            Arr.flatMap(({ html }) => html),
            Arr.join("\n<hr>\n"),
          ),
          format: "html",
        });
      }),
    ),
};

/** @hime5 injection-bisect.mbox.mail-readers */
export const MAIL_READERS: readonly Reader[] = [mboxReader, emailReader];
