import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { fileTypeFromBuffer } from "file-type";

import type { Document, Parser, Reader, Unreadable } from "#/document/index.ts";
import {
  DEFAULT_PARSERS,
  ReadError,
  AUTO,
  isNamed,
  plainParser,
  BINARY,
  called,
  isBinary,
  itself,
  withUnreadable,
} from "#/document/index.ts";

import { ARCHIVE_FORMATS, archiveReadersOf } from "./archive.ts";
import { DEFAULT_READERS } from "./readers.ts";

/**
 * Position used when a name has no slash, so the whole name is the file name.
 * @hime5 injection-bisect.document.not-found
 */
const NOT_FOUND = -1;

/** Parsers and readers to use instead of the defaults when reading a document. */
export interface Formats {
  readonly parsers?: readonly Parser[];
  readonly readers?: readonly Reader[];
}

/** Bytes to read with an optional file name and a forced format, along with the formats to try. */
export interface ReadInput extends Formats {
  readonly bytes: Uint8Array;
  readonly format?: string;
  readonly name?: string;
}

/**
 * Reason recorded when bytes read as text are not valid UTF-8 and were decoded with replacement
 * characters.
 * @hime5 injection-bisect.document.not-utf8
 */
const NOT_UTF8 = "not valid UTF-8 text";

/**
 * Decoder that replaces invalid bytes so text can still be produced from malformed input.
 * @hime5 injection-bisect.document.lossy-decoder
 */
const lossy = new TextDecoder();

/**
 * Decoder that fails on invalid UTF-8, used to detect whether bytes are proper text.
 * @hime5 injection-bisect.document.strict-decoder
 */
const strict = new TextDecoder("utf-8", { fatal: true });

/** Decodes bytes as UTF-8 text, giving nothing when they are not valid UTF-8. */
const strictTextOf = Option.liftThrowable((bytes: Uint8Array) => strict.decode(bytes));

/** Marks the whole text as unreadable when it looks like binary data. */
const binaryIn = (text: string): readonly Unreadable[] => {
  if (isBinary(text)) {
    return [itself(BINARY)];
  }
  return [];
};

/** Turns raw bytes into a text document, noting when they were not valid UTF-8 or look binary. */
const decoded = (bytes: Uint8Array, format: string): Document =>
  Option.match(strictTextOf(bytes), {
    onNone: () => ({ text: lossy.decode(bytes), format, unreadable: [itself(NOT_UTF8)] }),
    onSome: (text) => withUnreadable(binaryIn(text))({ text, format }),
  });

/** Lowercase extension of a file name including its dot, or empty when it has none. */
const extensionOf = (name: string): string =>
  pipe(
    name,
    Str.lastIndexOf("."),
    Option.match({
      onNone: () => "",
      onSome: (dot) => pipe(name, Str.slice(dot), Str.toLowerCase),
    }),
  );

/** Text parsers to try, always ending with the plain text parser as a fallback. */
const parsersOf = ({ parsers = DEFAULT_PARSERS }: Formats): readonly Parser[] => [
  ...parsers,
  plainParser,
];

/** Binary format readers to try, the defaults unless others are given. */
const readersOf = ({ readers = DEFAULT_READERS }: Formats): readonly Reader[] => readers;

/** Archive formats to offer, none when no readers are enabled. */
const archivesOf = <Archive>(
  formats: Formats,
  archives: readonly Archive[],
): readonly Archive[] => {
  if (Arr.isReadonlyArrayEmpty(readersOf(formats))) {
    return [];
  }
  return archives;
};

/** Every format name a caller may ask for, starting with automatic detection. */
export const formatsOf = (formats: Formats = {}): readonly string[] => [
  AUTO,
  ...pipe(
    parsersOf(formats),
    Arr.map(({ format }) => format),
  ),
  ...pipe(
    readersOf(formats),
    Arr.map(({ format }) => format),
  ),
  ...archivesOf(formats, ARCHIVE_FORMATS),
];

/** Reads the input with the reader or parser of the given format, failing on an unknown format. */
const named = (input: ReadInput, format: string): Effect.Effect<Document, ReadError> =>
  Option.match(
    Arr.findFirst(readersOf(input), (reader) => reader.format === format),
    {
      onSome: (reader) => reader.read(input.bytes),
      onNone: () =>
        Option.match(Arr.findFirst(parsersOf(input), isNamed(format)), {
          onSome: (parser) => Effect.succeed(decoded(input.bytes, parser.format)),
          onNone: () => Effect.fail(ReadError.make({ reason: `unknown format: ${format}` })),
        }),
    },
  );

/** Tells whether a reader or parser handles any of the given extensions or file names. */
const withExtension =
  (names: readonly string[]) =>
  ({ extensions }: { readonly extensions: readonly string[] }): boolean =>
    pipe(
      names,
      Arr.some((name) => extensions.includes(name)),
    );

/** Extension guessed from the file's magic bytes, if any. */
const sniffed = (bytes: Uint8Array): Effect.Effect<readonly string[]> =>
  Effect.promise(() => fileTypeFromBuffer(bytes)).pipe(
    Effect.map((type) =>
      Option.fromNullishOr(type).pipe(
        Option.map(({ ext }) => `.${ext}`),
        Option.toArray,
      ),
    ),
  );

/** Tells whether a reader recognizes the bytes by their content. */
const accepting =
  (bytes: Uint8Array) =>
  ({ accepts }: Reader): boolean =>
    Option.exists(Option.fromNullishOr(accepts), (accept) => accept(bytes));

/**
 * Picks a format by file name, then by magic bytes, then by content, falling back to plain text.
 */
const detected = (input: ReadInput): Effect.Effect<Document, ReadError> =>
  Effect.gen(function* detect() {
    const name = input.name ?? "";
    const slash = Option.getOrElse(Str.lastIndexOf("/")(name), () => NOT_FOUND);
    const fileName = pipe(name, Str.slice(slash + "/".length), Str.toLowerCase);
    const candidates = [...readersOf(input), ...parsersOf(input)];
    const byName = Arr.findFirst(candidates, withExtension([extensionOf(name), fileName]));
    const signature = yield* sniffed(input.bytes);
    const bySignature = Arr.findFirst(candidates, withExtension(signature));
    const byContent = Arr.findFirst(readersOf(input), accepting(input.bytes));
    return yield* Option.match(Option.firstSomeOf([byName, bySignature, byContent]), {
      onSome: ({ format }) => named(input, format),
      onNone: () => Effect.succeed(decoded(input.bytes, AUTO)),
    });
  });

/** Reads one input, adding archive readers that read each archive member the same way. */
const partOf = (input: ReadInput): Effect.Effect<Document, ReadError> => {
  const archiveReaders = archiveReadersOf(({ bytes, name }) =>
    partOf({ ...input, bytes, name, format: AUTO }),
  );
  const withArchive = {
    ...input,
    readers: [...readersOf(input), ...archivesOf(input, archiveReaders)],
  };
  const format = input.format ?? AUTO;
  if (format === AUTO) {
    return detected(withArchive);
  }
  return named(withArchive, format);
};

/**
 * Reads any supported file into text with its format and the parts that could not be read, labeled
 * with the file name.
 */
export const readDocument = (input: ReadInput): Effect.Effect<Document, ReadError> =>
  partOf(input).pipe(Effect.map(called(input.name ?? "")));
