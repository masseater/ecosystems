import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import PostalMime from "postal-mime";
import type { Address } from "postal-mime";

import type { Document, Reader, Unreadable, ReadError } from "#/document/index.ts";
import { readErrorOf, withUnreadable } from "#/document/index.ts";

/** Message as parsed by postal-mime. */
type Email = Awaited<ReturnType<typeof PostalMime.parse>>;

/**
 * Byte range at the start of a file that is inspected to recognize an email.
 * @hime5 injection-bisect.email.head
 */
const HEAD = { start: 0, end: 4096 } as const;

/**
 * Pattern of a header field at the very start of the file, as an email begins.
 * @hime5 injection-bisect.email.header-start
 */
const HEADER_START = /^[\w-]+:/u;

/**
 * Pattern of a From header line, which every email has.
 * @hime5 injection-bisect.email.from-header
 */
const FROM = /^From:/imu;

/**
 * Pattern of a common header besides From, required so a file that merely starts with From is not
 * taken for mail.
 * @hime5 injection-bisect.email.other-header
 */
const OTHER_HEADER = /^(?:Subject|Date|To|MIME-Version|Message-ID|Received):/imu;

/**
 * Reason recorded for each attachment, since attachments are listed but their contents are not
 * scanned.
 * @hime5 injection-bisect.email.not-read
 */
const NOT_READ = "attachment is not read";

/**
 * Decoder that maps every byte to a character, so the head of any file can be matched against
 * header patterns.
 * @hime5 injection-bisect.email.latin1
 */
const latin1 = new TextDecoder("latin1");

/** Recognizes an email by header lines at the start of the file when its name gives no hint. */
export const looksLikeEmail = (bytes: Uint8Array): boolean => {
  const head = latin1.decode(bytes.subarray(HEAD.start, HEAD.end));
  return HEADER_START.test(head) && FROM.test(head) && OTHER_HEADER.test(head);
};

/** Formats a mail address as display name followed by the address in angle brackets. */
const addressOf = (address: Address): string =>
  Option.match(Option.fromNullishOr(address.address), {
    onNone: () => address.name,
    onSome: (mail) => Str.trim(`${address.name} <${mail}>`),
  });

/** Header line for the readable text, left out when its value is blank. */
const headerLine = (name: string, value: string): readonly string[] => {
  if (Str.trim(value) === "") {
    return [];
  }
  return [`${name}: ${value}`];
};

/**
 * Whether the message text should be treated as HTML or plain text, depending on whether it has an
 * HTML body.
 */
const formatOf = (email: Email): string =>
  Option.match(Option.fromNullishOr(email.html), {
    onNone: () => "plain",
    onSome: () => "html",
  });

/** Lists each attachment by file name, or media type when unnamed, as content left unread. */
const attachmentsOf = ({ attachments }: Email): readonly Unreadable[] =>
  pipe(
    attachments,
    Arr.map(({ filename, mimeType }) => ({
      name: Option.fromNullishOr(filename).pipe(
        Option.filter(Str.isNonEmpty),
        Option.getOrElse(() => mimeType),
      ),
      reason: NOT_READ,
    })),
  );

/**
 * Turns a parsed message into text with From, To and Subject header lines followed by its bodies,
 * noting attachments as unread.
 */
const documentOf = (email: Email): Document => {
  const from = Option.fromNullishOr(email.from).pipe(Option.map((address) => addressOf(address)));
  const to = Option.fromNullishOr(email.to).pipe(
    Option.map((addresses) =>
      pipe(
        addresses,
        Arr.map((address) => addressOf(address)),
        Arr.join(", "),
      ),
    ),
  );
  const headers = [
    ...headerLine(
      "From",
      Option.getOrElse(from, () => ""),
    ),
    ...headerLine(
      "To",
      Option.getOrElse(to, () => ""),
    ),
    ...headerLine("Subject", email.subject ?? ""),
  ];
  const bodies = Arr.getSomes([Option.fromNullishOr(email.text), Option.fromNullishOr(email.html)]);
  const text = pipe([pipe(headers, Arr.join("\n")), ...bodies], Arr.join("\n\n"));
  return withUnreadable(attachmentsOf(email))({ text, format: formatOf(email) });
};

/**
 * Parses raw message bytes into a readable document, failing with a read error when the message
 * cannot be parsed.
 */
export const emailOf = (bytes: Uint8Array): Effect.Effect<Document, ReadError> =>
  Effect.tryPromise({
    try: () => PostalMime.parse(bytes),
    catch: readErrorOf,
  }).pipe(Effect.map((email) => documentOf(email)));

/**
 * Reader of .eml files and of content recognized as an email.
 * @hime5 injection-bisect.email.reader
 */
export const emailReader: Reader = {
  format: "email",
  extensions: [".eml"],
  accepts: looksLikeEmail,
  read: emailOf,
};
