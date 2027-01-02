import MsgReaderModule from "@kenjiuno/msgreader";
import type { FieldsData } from "@kenjiuno/msgreader";
import { Effect, Option, Predicate, String as Str, Array as Arr, pipe } from "effect";
import { escapeText } from "entities/escape";

import type { Document, Reader, Unreadable } from "#/document/index.ts";
import { ReadError, readErrorOf, withUnreadable } from "#/document/index.ts";

import { attachmentUnreadablesOf } from "./attachments.ts";
import { hasStream } from "./cfb.ts";

/** @hime5 injection-bisect.outlook.property-stream */
const PROPERTY_STREAM = "__substg1.0_";

const MsgReader = Option.liftPredicate(MsgReaderModule, Predicate.hasProperty("default")).pipe(
  Option.map(({ default: nested }) => nested),
  Option.filter((candidate): candidate is typeof MsgReaderModule =>
    Predicate.isFunction(candidate),
  ),
  Option.getOrElse(() => MsgReaderModule),
);

const presentIn = (parts: readonly (string | null | undefined)[]): string =>
  pipe(
    parts,
    Arr.flatMap((part) => Option.toArray(Option.fromNullishOr(part))),
    Arr.join(" "),
  );

const addressOf = ({ name, email, smtpAddress }: FieldsData): string =>
  presentIn([name, Option.getOrElse(Option.fromNullishOr(smtpAddress), () => email)]);

const headersOf = (fields: FieldsData): readonly string[] => [
  `From: ${presentIn([fields.senderName, fields.senderEmail])}`,
  `To: ${pipe(
    Option.getOrElse(Option.fromNullishOr(fields.recipients), () => []),
    Arr.map((recipient) => addressOf(recipient)),
    Arr.join(", "),
  )}`,
  `Subject: ${Option.getOrElse(Option.fromNullishOr(fields.subject), () => "")}`,
  ...pipe(
    Option.getOrElse(Option.fromNullishOr(fields.attachments), () => []),
    Arr.flatMap(({ fileName }) =>
      Option.fromNullishOr(fileName).pipe(
        Option.map((name) => `Attachment: ${name}`),
        Option.toArray,
      ),
    ),
  ),
];

const attachmentsOf = (fields: FieldsData): readonly Unreadable[] =>
  attachmentUnreadablesOf(
    pipe(
      Option.fromNullishOr(fields.attachments),
      Option.getOrElse(() => []),
      Arr.map(({ fileName, fileNameShort, name, attachMimeTag }) => ({
        names: [fileName, fileNameShort, name, attachMimeTag],
      })),
    ),
  );

const documentOf = (fields: FieldsData): Document => {
  const headers = pipe(
    headersOf(fields),
    Arr.filter((line) => !Str.endsWith(": ")(line)),
  );
  const document = Option.match(Option.fromNullishOr(fields.bodyHtml), {
    onSome: (html) => ({
      text: pipe(
        [
          ...pipe(
            headers,
            Arr.map((line) => `<p>${escapeText(line)}</p>`),
          ),
          html,
        ],
        Arr.join("\n"),
      ),
      format: "html",
    }),
    onNone: () => ({
      text: pipe(
        [
          pipe(headers, Arr.join("\n")),
          Option.getOrElse(Option.fromNullishOr(fields.body), () => ""),
        ],
        Arr.join("\n\n"),
        Str.trim,
      ),
      format: "plain",
    }),
  });
  return withUnreadable(attachmentsOf(fields))(document);
};

/** @hime5 injection-bisect.outlook.reader */
export const outlookReader: Reader = {
  format: "msg",
  extensions: [".msg"],
  accepts: hasStream((name) => Str.startsWith(PROPERTY_STREAM)(name)),
  read: (bytes) =>
    Effect.try({
      try: () =>
        new MsgReader(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)).getFileData(),
      catch: readErrorOf,
    }).pipe(
      Effect.flatMap((fields) =>
        Option.match(Option.fromNullishOr(fields.error), {
          onNone: () => Effect.succeed(documentOf(fields)),
          onSome: (reason) => Effect.fail(ReadError.make({ reason })),
        }),
      ),
    ),
};
