import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { escapeText } from "entities/escape";

import type { Document, Reader, Span, Unreadable } from "#/document/index.ts";
import { partsInside, withUnreadable } from "#/document/index.ts";

import { emailOf, emailReader, looksLikeEmail } from "./email.ts";

/**
 * Pattern of the first From line that begins an mbox file, stripped before checking that an email
 * follows.
 * @hime5 injection-bisect.mbox.separator
 */
const SEPARATOR = /^From .*\r?\n/mu;

/**
 * Pattern of every From line that starts a message in an mbox file.
 * @hime5 injection-bisect.mbox.separators
 */
const SEPARATORS = /^From .*\r?\n/gmu;

/**
 * Greater-than sign quoting a From line inside a message body, removed to restore the original
 * line.
 * @hime5 injection-bisect.mbox.from-escape
 */
const ESCAPE = /^>(?=>*From )/gmu;

/**
 * Text every mbox file begins with.
 * @hime5 injection-bisect.mbox.from-line
 */
const FROM_LINE = "From ";

/**
 * Offset of the first message and fallback offset of a match.
 * @hime5 injection-bisect.mbox.start
 */
const START = 0;

/**
 * First number given to messages when naming them in unreadable parts.
 * @hime5 injection-bisect.mbox.numbered-from
 */
const NUMBERED_FROM = 1;

/**
 * Encodes the head of the file back to bytes so the email check can run on its first message.
 * @hime5 injection-bisect.mbox.encoder
 */
const encoder = new TextEncoder();

/**
 * Decoder that maps every byte to one character, so text offsets equal byte offsets.
 * @hime5 injection-bisect.mbox.latin1
 */
const latin1 = new TextDecoder("latin1");

/** One mailbox message as HTML fragments and the parts of it that could not be read. */
interface Message {
  readonly html: readonly string[];
  readonly unreadable: readonly Unreadable[];
}

/** Message text as HTML, wrapping each plain text line in a paragraph. */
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

/** Ranges of each message between the From lines, leaving out blank ones. */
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

/** Splits a mailbox into the bytes of each message with From escapes removed. */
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

/** Recognizes a mailbox by its leading From line followed by an email. */
const looksLikeMbox = (bytes: Uint8Array): boolean => {
  const head = latin1.decode(bytes);
  return (
    Str.startsWith(FROM_LINE)(head) &&
    looksLikeEmail(encoder.encode(Str.replace(SEPARATOR, "")(head)))
  );
};

/** Reads one mailbox message, recording it as unreadable instead of failing the whole mailbox. */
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

/**
 * Reader of mailbox files that joins every message into one HTML document.
 * @hime5 injection-bisect.mbox.reader
 */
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

/**
 * Readers of mail files, mailboxes before single emails.
 * @hime5 injection-bisect.mbox.mail-readers
 */
export const MAIL_READERS: readonly Reader[] = [mboxReader, emailReader];
