import { baseName, toPosix } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, Number as Num, Option, String as Str, pipe } from "effect";
import { fileTypeFromBuffer } from "file-type";

import type { Document, Parser, Reader, Unreadable } from "#/document/index.ts";
import {
  DEFAULT_PARSERS,
  ReadError,
  AUTO,
  isNamed,
  plainParser,
  UNREADABLE_BINARY,
  called,
  isBinary,
  itself,
  withUnreadable,
} from "#/document/index.ts";

import { ARCHIVE_FORMATS, archiveReadersOf } from "./archive.ts";
import { DEFAULT_READERS } from "./readers.ts";
import { spending, TOO_LARGE } from "./unpack.ts";
import type { Budget } from "./unpack.ts";
import { filesInZip, isZip } from "./zip.ts";

/** @hime5 injection-bisect.document.formats */
export interface Formats {
  readonly parsers?: readonly Parser[];
  readonly readers?: readonly Reader[];
}

/** @hime5 injection-bisect.document.read-input */
export interface ReadInput extends Formats {
  readonly bytes: Uint8Array;
  readonly format?: string;
  readonly name?: string;
}

/** @hime5 injection-bisect.document.not-utf8 */
const NOT_UTF8 = "not valid UTF-8 text";

/** @hime5 injection-bisect.document.outermost */
const OUTERMOST = 0;

/** @hime5 injection-bisect.document.inner */
const INNER = 1;

/** @hime5 injection-bisect.document.deepest-archive */
const DEEPEST_ARCHIVE = 8;

/** @hime5 injection-bisect.document.too-deep */
const TOO_DEEP = `inside more than ${DEEPEST_ARCHIVE} archives`;

/** @hime5 injection-bisect.document.lossy-decoder */
const lossy = new TextDecoder();

/** @hime5 injection-bisect.document.strict-decoder */
const strict = new TextDecoder("utf-8", { fatal: true });

const strictTextOf = Option.liftThrowable((bytes: Uint8Array) => strict.decode(bytes));

const binaryIn = (text: string): readonly Unreadable[] => {
  if (isBinary(text)) {
    return [itself(UNREADABLE_BINARY)];
  }
  return [];
};

const decoded = (bytes: Uint8Array, format: string): Document =>
  Option.match(strictTextOf(bytes), {
    onNone: () => ({ text: lossy.decode(bytes), format, unreadable: [itself(NOT_UTF8)] }),
    onSome: (text) => withUnreadable(binaryIn(text))({ text, format }),
  });

const fileNameOf = (name: string): string => pipe(name, toPosix, baseName, Str.toLowerCase);

const extensionOf = (name: string): string => {
  const fileName = fileNameOf(name);
  return pipe(
    fileName,
    Str.lastIndexOf("."),
    Option.match({
      onNone: () => "",
      onSome: (dot) => pipe(fileName, Str.slice(dot), Str.toLowerCase),
    }),
  );
};

const parsersOf = ({ parsers = DEFAULT_PARSERS }: Formats): readonly Parser[] => [
  ...parsers,
  plainParser,
];

const readersOf = ({ readers = DEFAULT_READERS }: Formats): readonly Reader[] => readers;

const archivesOf = <Archive>(
  formats: Formats,
  archives: readonly Archive[],
): readonly Archive[] => {
  if (Arr.isReadonlyArrayEmpty(readersOf(formats))) {
    return [];
  }
  return archives;
};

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

const withExtension =
  (names: readonly string[]) =>
  ({ extensions }: { readonly extensions: readonly string[] }): boolean =>
    pipe(
      names,
      Arr.some((name) => extensions.includes(name)),
    );

const sniffed = (bytes: Uint8Array): Effect.Effect<readonly string[]> =>
  Effect.promise(() => fileTypeFromBuffer(bytes)).pipe(
    Effect.map((type) =>
      Option.fromNullishOr(type).pipe(
        Option.map(({ ext }) => `.${ext}`),
        Option.toArray,
      ),
    ),
  );

const accepting =
  (bytes: Uint8Array) =>
  ({ accepts }: Reader): boolean =>
    Option.exists(Option.fromNullishOr(accepts), (accept) => accept(bytes));

const detected = Effect.fn(function* detected(
  input: ReadInput,
): Effect.fn.Return<Document, ReadError> {
  const name = input.name ?? "";
  const fileName = fileNameOf(name);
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

const ignoreUnlessTooLarge = (error: ReadError): Effect.Effect<void, ReadError> => {
  if (error.reason === TOO_LARGE) {
    return Effect.fail(error);
  }
  return Effect.void;
};

const spendAll = (bytes: Uint8Array, budget: Budget): Effect.Effect<void, ReadError> => {
  if (!isZip(bytes)) {
    return Effect.void;
  }
  return filesInZip(bytes).pipe(
    Effect.flatMap((files) => {
      const sizes = pipe(
        files,
        Arr.map(({ size }) => size),
      );
      return budget.check(Num.sumAll(sizes)).pipe(
        Effect.andThen(
          Effect.forEach(
            files,
            ({ drain }) =>
              drain(budget.spend).pipe(Effect.catchTag("ReadError", ignoreUnlessTooLarge)),
            {
              concurrency: 1,
              discard: true,
            },
          ),
        ),
      );
    }),
  );
};

const boundedBy =
  (budget: Budget) =>
  (reader: Reader): Reader => ({
    ...reader,
    read: (bytes) => spendAll(bytes, budget).pipe(Effect.andThen(reader.read(bytes))),
  });

const partOf = (
  input: ReadInput,
  budget: Budget,
  depth: number,
): Effect.Effect<Document, ReadError> => {
  const archiveReaders = archiveReadersOf(({ bytes, name }) => {
    if (depth === DEEPEST_ARCHIVE) {
      return Effect.fail(ReadError.make({ reason: TOO_DEEP }));
    }
    return partOf({ ...input, bytes, name, format: AUTO }, budget, depth + INNER);
  }, budget.spend);
  const readers = pipe(readersOf(input), Arr.map(boundedBy(budget)));
  const withArchive = { ...input, readers: [...readers, ...archivesOf(input, archiveReaders)] };
  const format = input.format ?? AUTO;
  if (format === AUTO) {
    return detected(withArchive);
  }
  return named(withArchive, format);
};

export const readDocument = (input: ReadInput): Effect.Effect<Document, ReadError> =>
  spending.pipe(
    Effect.flatMap((budget) => partOf(input, budget, OUTERMOST)),
    Effect.map(called(input.name ?? "")),
  );
