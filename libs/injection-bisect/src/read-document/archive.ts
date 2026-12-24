import { Effect, Option, Stream, Array as Arr, String as Str, pipe } from "effect";
import { Tar } from "effect/encoding";

import type { Document, Reader, Unreadable, ReadError } from "#/document/index.ts";
import { readErrorOf, BINARY, isBinary, partsInside, withUnreadable } from "#/document/index.ts";

import { unpacked } from "./unpack.ts";
import type { Spend } from "./unpack.ts";
import { filesInZip } from "./zip.ts";

/** @hime5 injection-bisect.archive.entry */
export interface Entry {
  readonly bytes: Uint8Array;
  readonly name: string;
}

/** @hime5 injection-bisect.archive.packed-entry */
type PackedEntry = Readonly<{ name: string; bytes: Effect.Effect<Uint8Array, ReadError> }>;

/** @hime5 injection-bisect.archive.read-entry */
export type ReadEntry = (entry: Entry) => Effect.Effect<Document, ReadError>;

/** @hime5 injection-bisect.archive.fence */
const FENCE = /`+/gu;

/** @hime5 injection-bisect.archive.shortest-fence */
const SHORTEST_FENCE = 3;

/** @hime5 injection-bisect.archive.longer */
const LONGER = 1;

/** @hime5 injection-bisect.archive.formats */
export const ARCHIVE_FORMATS = ["zip", "tar", "gzip"] as const;

/** @hime5 injection-bisect.archive.start */
const START = 0;

/** @hime5 injection-bisect.archive.metadata */
const METADATA: readonly {
  readonly matchesName: (baseName: string) => boolean;
  readonly magic: string;
}[] = [
  { matchesName: Str.startsWith("._"), magic: "\u0000\u0005\u0016\u0007" },
  { matchesName: (baseName) => baseName === ".DS_Store", magic: "\u0000\u0000\u0000\u0001Bud1" },
];

/** @hime5 injection-bisect.archive.latin1 */
const latin1 = new TextDecoder("latin1");

/** @hime5 injection-bisect.archive.section */
interface Section {
  readonly lines: readonly string[];
  readonly unreadable: readonly Unreadable[];
}

const isFile = (name: string): boolean => !Str.endsWith("/")(name);

const baseNameOf = (name: string): string =>
  pipe(
    Str.split("/")(name),
    Arr.last,
    Option.getOrElse(() => name),
  );

const isMetadata = ({ name, bytes }: Entry): boolean => {
  const baseName = baseNameOf(name);
  return pipe(
    METADATA,
    Arr.some(
      ({ matchesName, magic }) =>
        matchesName(baseName) && latin1.decode(bytes.subarray(START, magic.length)) === magic,
    ),
  );
};

const fenceFor = (text: string): string => {
  const runs = Array.from(Str.matchAll(FENCE)(text), ([run]) => run.length + LONGER);
  return Str.repeat(Math.max(SHORTEST_FENCE, ...runs))("`");
};

const binaryPartsOf = (name: string, unreadable: readonly Unreadable[]): readonly Unreadable[] => {
  if (
    pipe(
      unreadable,
      Arr.some((part) => part.name === name),
    )
  ) {
    return unreadable;
  }
  return [...unreadable, { name, reason: BINARY }];
};

const sectionOf = (name: string, document: Document): Section => {
  const { text, format } = document;
  const unreadable = partsInside(name)(document);
  if (isBinary(text)) {
    return { lines: [], unreadable: binaryPartsOf(name, unreadable) };
  }
  if (Str.trim(text) === "") {
    return { lines: [], unreadable };
  }
  const fence = fenceFor(text);
  return { lines: [`## ${name}`, `${fence}${format}\n${text}\n${fence}`], unreadable };
};

const sectionsOf =
  (read: ReadEntry) =>
  (entries: readonly PackedEntry[]): Effect.Effect<Document> =>
    Effect.forEach(
      entries,
      ({ bytes: unpack, name }) =>
        unpack.pipe(
          Effect.map((bytes): Entry => ({ bytes, name })),
          Effect.flatMap((entry) => {
            if (isMetadata(entry)) {
              return Effect.succeed<Section>({ lines: [], unreadable: [] });
            }
            return read(entry).pipe(Effect.map((document) => sectionOf(name, document)));
          }),
          Effect.catchTag("ReadError", ({ reason }) =>
            Effect.succeed<Section>({ lines: [], unreadable: [{ name, reason }] }),
          ),
        ),
      { concurrency: 1 },
    ).pipe(
      Effect.map((sections) => {
        const unreadable = pipe(
          sections,
          Arr.flatMap((section) => section.unreadable),
        );
        return withUnreadable(unreadable)({
          text: pipe(
            sections,
            Arr.flatMap(({ lines }) => lines),
            Arr.join("\n\n"),
          ),
          format: "markdown",
        });
      }),
    );

const untarred = (bytes: Uint8Array): Effect.Effect<readonly PackedEntry[], ReadError> =>
  Stream.make(bytes).pipe(
    Stream.pipeThroughChannel(Tar.decode()),
    Stream.filter(({ header }) => header.type === "File" && isFile(header.path)),
    Stream.mapEffect(({ header, body }) =>
      body.pipe(
        Stream.mkUint8Array,
        Effect.map((data): PackedEntry => ({ name: header.path, bytes: Effect.succeed(data) })),
      ),
    ),
    Stream.runCollect,
    Effect.mapError(readErrorOf),
  );

export const archiveReadersOf = (read: ReadEntry, spend: Spend): readonly Reader[] => [
  {
    format: "zip",
    extensions: [".zip"],
    read: (bytes) =>
      filesInZip(bytes).pipe(
        Effect.map((files) =>
          pipe(
            files,
            Arr.filter(({ name }) => isFile(name)),
            Arr.map(({ name, read: unpack }): PackedEntry => ({ name, bytes: unpack(spend) })),
          ),
        ),
        Effect.flatMap(sectionsOf(read)),
      ),
  },
  {
    format: "tar",
    extensions: [".tar"],
    read: (bytes) => untarred(bytes).pipe(Effect.flatMap(sectionsOf(read))),
  },
  {
    format: "gzip",
    extensions: [".gz", ".tgz", ".tar.gz"],
    read: (bytes) =>
      unpacked({ bytes, format: "gzip" }, spend).pipe(
        Effect.flatMap((inner) => read({ bytes: inner, name: "" })),
      ),
  },
];
