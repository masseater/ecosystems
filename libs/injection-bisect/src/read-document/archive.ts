import { Effect, Option, Stream, Array as Arr, Record as Rec, String as Str, pipe } from "effect";
import { Tar } from "effect/encoding";
import { unzip } from "fflate";
import type { Unzipped } from "fflate";

import type { Document, Reader, Unreadable, ReadError } from "#/document/index.ts";
import { readErrorOf, BINARY, isBinary, partsInside, withUnreadable } from "#/document/index.ts";

export interface Entry {
  readonly bytes: Uint8Array;
  readonly name: string;
}

export type ReadEntry = (entry: Entry) => Effect.Effect<Document, ReadError>;

/** @hime5 injection-bisect.archive.fence Matches runs of backticks so a fence longer than any of them can be chosen. */
const FENCE = /`+/gu;

/** @hime5 injection-bisect.archive.shortest-fence Fewest backticks a Markdown code fence may have. */
const SHORTEST_FENCE = 3;

/** @hime5 injection-bisect.archive.longer How many backticks the fence adds over the longest run inside the text. */
const LONGER = 1;

/** @hime5 injection-bisect.archive.formats Archive formats whose entries are read one by one. */
export const ARCHIVE_FORMATS = ["zip", "tar", "gzip"] as const;

/** @hime5 injection-bisect.archive.start Offset where the magic bytes of an entry are compared. */
const START = 0;

/** @hime5 injection-bisect.archive.metadata macOS metadata files recognized by path and magic bytes, which are left out of archives. */
const METADATA = [
  { named: /(?:^|\/)\._[^/]*$/u, magic: "\u0000\u0005\u0016\u0007" },
  { named: /(?:^|\/)\.DS_Store$/u, magic: "\u0000\u0000\u0000\u0001Bud1" },
] as const;

/** @hime5 injection-bisect.archive.latin1 Decodes entry bytes one to one so they can be compared with magic strings. */
const latin1 = new TextDecoder("latin1");

interface Section {
  readonly lines: readonly string[];
  readonly unreadable: readonly Unreadable[];
}

const isFile = (name: string): boolean => !Str.endsWith("/")(name);

const isMetadata = ({ name, bytes }: Entry): boolean =>
  pipe(
    METADATA,
    Arr.some(
      ({ named, magic }) =>
        named.test(name) && latin1.decode(bytes.subarray(START, magic.length)) === magic,
    ),
  );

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
  (entries: readonly Entry[]): Effect.Effect<Document> =>
    Effect.forEach(
      pipe(
        entries,
        Arr.filter((entry) => !isMetadata(entry)),
      ),
      ({ bytes, name }) =>
        read({ bytes, name }).pipe(
          Effect.map((document) => sectionOf(name, document)),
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

const settled = <Data>(cause: unknown, data: Data): Effect.Effect<Data, ReadError> =>
  Option.match(Option.fromNullishOr(cause), {
    onNone: () => Effect.succeed(data),
    onSome: () => Effect.fail(readErrorOf(cause)),
  });

const unzipped = (bytes: Uint8Array): Effect.Effect<Unzipped, ReadError> =>
  Effect.callback<Unzipped, ReadError>((resume) => {
    unzip(bytes, { filter: ({ name }) => isFile(name) }, (cause, files) => {
      resume(settled(cause, files));
    });
  });

const untarred = (bytes: Uint8Array): Effect.Effect<readonly Entry[], ReadError> =>
  Stream.make(bytes).pipe(
    Stream.pipeThroughChannel(Tar.decode()),
    Stream.filter(({ header }) => header.type === "File" && isFile(header.path)),
    Stream.mapEffect(({ header, body }) =>
      body.pipe(
        Stream.mkUint8Array,
        Effect.map((data): Entry => ({ name: header.path, bytes: data })),
      ),
    ),
    Stream.runCollect,
    Effect.mapError(readErrorOf),
  );

const gunzipped = (bytes: Uint8Array): Effect.Effect<Uint8Array, ReadError> =>
  Effect.tryPromise({
    try: () =>
      new Response(
        new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).bytes(),
    catch: readErrorOf,
  });

export const archiveReadersOf = (read: ReadEntry): readonly Reader[] => [
  {
    format: "zip",
    extensions: [".zip"],
    read: (bytes) =>
      unzipped(bytes).pipe(
        Effect.map((files) =>
          pipe(
            Rec.toEntries(files),
            Arr.map(([name, data]) => ({ name, bytes: data })),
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
      gunzipped(bytes).pipe(Effect.flatMap((inner) => read({ bytes: inner, name: "" }))),
  },
];
