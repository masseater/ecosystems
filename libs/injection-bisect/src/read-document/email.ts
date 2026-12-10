import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import PostalMime from "postal-mime";
import type { Address } from "postal-mime";

import type { Document, Reader, Unreadable, ReadError } from "#/document/index.ts";
import { readErrorOf, withUnreadable } from "#/document/index.ts";

type Email = Awaited<ReturnType<typeof PostalMime.parse>>;

/** @hime5 injection-bisect.email.head */
const HEAD = { start: 0, end: 4096 } as const;

/** @hime5 injection-bisect.email.header-start */
const HEADER_START = /^[\w-]+:/u;

/** @hime5 injection-bisect.email.from-header */
const FROM_HEADER = "from:";

/** @hime5 injection-bisect.email.other-headers */
const OTHER_HEADERS: readonly string[] = [
  "subject:",
  "date:",
  "to:",
  "mime-version:",
  "message-id:",
  "received:",
];

/** @hime5 injection-bisect.email.not-read */
const NOT_READ = "attachment is not read";

/** @hime5 injection-bisect.email.latin1 */
const latin1 = new TextDecoder("latin1");

const hasHeaderPrefix = (lines: readonly string[], prefixes: readonly string[]): boolean =>
  pipe(
    lines,
    Arr.some((line) =>
      pipe(
        prefixes,
        Arr.some((prefix) => Str.startsWith(prefix)(line)),
      ),
    ),
  );

export const looksLikeEmail = (bytes: Uint8Array): boolean => {
  const head = latin1.decode(bytes.subarray(HEAD.start, HEAD.end));
  if (!HEADER_START.test(head)) {
    return false;
  }
  const lowerLines = pipe(Str.split("\n")(head), Arr.map(Str.toLowerCase));
  return hasHeaderPrefix(lowerLines, [FROM_HEADER]) && hasHeaderPrefix(lowerLines, OTHER_HEADERS);
};

const addressOf = (address: Address): string =>
  Option.match(Option.fromNullishOr(address.address), {
    onNone: () => address.name,
    onSome: (mail) => Str.trim(`${address.name} <${mail}>`),
  });

const headerLine = (name: string, value: string): readonly string[] => {
  if (Str.trim(value) === "") {
    return [];
  }
  return [`${name}: ${value}`];
};

const formatOf = (email: Email): string =>
  Option.match(Option.fromNullishOr(email.html), {
    onNone: () => "plain",
    onSome: () => "html",
  });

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

export const emailOf = (bytes: Uint8Array): Effect.Effect<Document, ReadError> =>
  Effect.tryPromise({
    try: () => PostalMime.parse(bytes),
    catch: readErrorOf,
  }).pipe(Effect.map((email) => documentOf(email)));

/** @hime5 injection-bisect.email.reader */
export const emailReader: Reader = {
  format: "email",
  extensions: [".eml"],
  accepts: looksLikeEmail,
  read: emailOf,
};
