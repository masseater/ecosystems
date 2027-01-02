import { Array as Arr, Effect, Option, Record, String as Str, pipe } from "effect";

import type { Reader } from "#/document/index.ts";
import { ReadError, readErrorOf } from "#/document/index.ts";

/** @hime5 injection-bisect.office.start */
const START = 0;

/** @hime5 injection-bisect.office.invalid-rtf */
const INVALID_RTF = "invalid RTF";

/** @hime5 injection-bisect.office.rtf-trailing */
const RTF_TRAILING = /[\0\s]+$/gu;

/** @hime5 injection-bisect.office.latin1 */
const latin1 = new TextDecoder("latin1");

/** @hime5 injection-bisect.office.kinds */
const KINDS = {
  docx: [".docx", ".docm", ".dotx"],
  pptx: [".pptx", ".pptm", ".ppsx"],
  odt: [".odt", ".ott"],
  odp: [".odp", ".otp"],
  rtf: [".rtf"],
  epub: [".epub"],
} as const;

type Kind = keyof typeof KINDS;

const rtfBytesOf = (bytes: Uint8Array): Option.Option<Uint8Array> => {
  const text = pipe(latin1.decode(bytes), Str.replaceAll(RTF_TRAILING, ""));
  const head = Str.trimStart(text);
  if (!Str.startsWith(String.raw`{\rtf`)(head) || !Str.endsWith("}")(head)) {
    return Option.none();
  }
  return Option.some(bytes.subarray(START, text.length));
};

const inputOf = (bytes: Uint8Array, fileType: Kind): Option.Option<Uint8Array> => {
  if (fileType === "rtf") {
    return rtfBytesOf(bytes);
  }
  return Option.some(bytes);
};

const markdownOf = (bytes: Uint8Array, fileType: Kind): Effect.Effect<string, ReadError> => {
  const input = inputOf(bytes, fileType);
  if (Option.isNone(input)) {
    return ReadError.make({ reason: INVALID_RTF });
  }
  const documentBytes = input.value;
  return Effect.tryPromise({ try: () => import("officeparser"), catch: readErrorOf }).pipe(
    Effect.flatMap(({ parseOffice }) =>
      Effect.tryPromise({
        try: () => parseOffice(documentBytes, { fileType }),
        catch: readErrorOf,
      }),
    ),
    Effect.flatMap((ast) =>
      Effect.tryPromise({
        try: () => ast.to("md"),
        catch: readErrorOf,
      }),
    ),
    Effect.map(({ value }) => value),
    Effect.withSpan("injection-bisect.office"),
  );
};

/** @hime5 injection-bisect.office.readers */
export const OFFICE_READERS: readonly Reader[] = Arr.map(
  Record.toEntries(KINDS),
  ([format, extensions]) => ({
    format,
    extensions,
    read: (bytes) =>
      markdownOf(bytes, format).pipe(Effect.map((text) => ({ text, format: "markdown" }))),
  }),
);
