import { nameLiteral, quoted, text } from "@r_masseater/node-repo/mapped-import";
import type { Segment } from "@r_masseater/node-repo/mapped-import";
import type { Issue, Mapped } from "@r_masseater/node-repo/mapped-import/mapper";
import { Array as Arr, Effect, Option, Record as Rec, Schema, pipe } from "effect";

import { readSong } from "#/read-song/index.ts";
import type { Named, Outline, SongSource, SourceIssue } from "#/read-song/index.ts";
import { SongSchema } from "#/song/index.ts";
import type { Song } from "#/song/index.ts";

/**
 * A song file as an import plugin hands it over: where it lives, its current text, and how to read
 * the files it pulls in.
 */
export interface SongModuleSource<Failure> {
  readonly path: string;
  readonly content: string;
  readonly read: (path: string) => Effect.Effect<string, Failure>;
}

/**
 * What importing a song file produces: the mapped TypeScript declaration, the decoded song when it
 * read cleanly, and the files to watch for changes.
 */
export interface SongModule {
  readonly mapped: Mapped;
  readonly song: Option.Option<Song>;
  readonly files: readonly string[];
}

/**
 * Keys of a song whose entries carry a name, so each can be typed with its literal name in the
 * generated declaration.
 */
type NamedField = {
  readonly [Field in keyof Song]: Song[Field] extends readonly { readonly name: string }[]
    ? Field
    : never;
}[keyof Song];

/**
 * Pairs each list of named entries in a song with the outline entry type, so the declaration can
 * map every name back to where it is written.
 * @hime5 fumx.song-module.named-fields
 */
const NAMED_FIELDS = {
  samples: "Sample",
  kits: "Kit",
  instruments: "Instrument",
  buses: "Bus",
  tracks: "Track",
  plugins: "Plugin",
} as const satisfies Readonly<Record<NamedField, Named["$type"]>>;

/**
 * Package specifier the generated song modules import the Song type and schema from.
 * @hime5 fumx.song-module.package-specifier
 */
const SONG_MODULE = "@r_masseater/fumx";

/**
 * Fallback declaration used when a song file fails to read, so the import still type-checks while
 * the errors are reported.
 * @hime5 fumx.song-module.never-song
 */
const NEVER_SONG = "export declare const song: never;\n";

/**
 * Writes the song title as a string literal, aliased to where the title appears in the source when
 * the outline knows it.
 */
const titleSegments = (song: Song, outline: Outline): readonly Segment[] =>
  Option.match(outline.title, {
    onNone: () => [text(quoted(song.title))],
    onSome: ({ start, end }): readonly Segment[] => [
      { kind: "alias", text: quoted(song.title), start, end },
    ],
  });

/**
 * Writes one named list of the song as a tuple type whose entries carry literal names linked back
 * to their positions in the source.
 */
const fieldSegments =
  (song: Song, outline: Outline) =>
  ([field, type]: readonly [NamedField, Named["$type"]]): readonly Segment[] => [
    text(`  readonly ${field}: readonly [\n`),
    ...pipe(
      song[field],
      Arr.flatMap(({ name }) => [
        text(`    Song["${field}"][number] & { readonly name: `),
        ...nameLiteral({
          name,
          span: pipe(
            outline.names,
            Arr.findFirst((found) => found.type === type && found.name === name),
            Option.map((found) => found.span),
          ),
        }),
        text(" },\n"),
      ]),
    ),
    text("  ];\n"),
  ];

/**
 * Builds the whole declaration of a song module, so editors see the title and every named entry as
 * literals mapped to the source.
 */
const segmentsOf = (song: Song, outline: Outline): readonly Segment[] => [
  text(`import type { Song } from "${SONG_MODULE}";\n`),
  text("export declare const song: Song & {\n  readonly title: "),
  ...titleSegments(song, outline),
  text(";\n"),
  ...pipe(Rec.toEntries(NAMED_FIELDS), Arr.flatMap(fieldSegments(song, outline))),
  text("};\n"),
];

/**
 * Turns a problem found while reading a song into a mapped issue, pointing at the import line when
 * the problem lies in another file.
 */
const issueOf =
  ({ path, outline }: Readonly<{ path: string; outline: Outline }>) =>
  (issue: SourceIssue): Issue => {
    if (issue.path === path) {
      return { message: issue.message, start: issue.start, end: issue.end };
    }
    const at = pipe(
      outline.imports,
      Arr.findFirst((found) => found.path === issue.path),
      Option.map((found) => found.span),
      Option.getOrElse(() => ({ start: 0, end: 0 })),
    );
    return {
      message: `${issue.path}:${String(issue.line)}:${String(issue.column)} ${issue.message}`,
      ...at,
    };
  };

/**
 * Builds the module result from a read song, falling back to a never-typed declaration with issues
 * when reading failed.
 */
const moduleOf =
  (path: string) =>
  (source: SongSource): SongModule => {
    if (source.status === "invalid") {
      return {
        mapped: {
          status: "error",
          fallback: NEVER_SONG,
          issues: pipe(source.issues, Arr.map(issueOf({ path, outline: source.outline }))),
        },
        song: Option.none(),
        files: source.outline.files,
      };
    }
    return {
      mapped: { status: "ok", segments: segmentsOf(source.song, source.outline) },
      song: Option.some(source.song),
      files: source.outline.files,
    };
  };

/**
 * Reads a song file, using the given text for the file itself, and produces its mapped declaration,
 * decoded song and watched files.
 */
export const songModuleOf = <Failure>({
  path,
  content,
  read,
}: SongModuleSource<Failure>): Effect.Effect<SongModule> =>
  readSong({
    path,
    read: (target) => {
      if (target === path) {
        return Effect.succeed(content);
      }
      return read(target);
    },
  }).pipe(Effect.map(moduleOf(path)));

/**
 * Serializes a song into JSON through its schema, so it can be embedded in generated runtime code.
 */
const encodeSong = Schema.encodeEffect(Schema.fromJsonString(SongSchema));

/**
 * Generates the runtime JavaScript of a song module, which decodes the embedded JSON back into a
 * song.
 */
export const songCodeOf = (song: Song): Effect.Effect<string> =>
  encodeSong(song).pipe(
    Effect.orDie,
    Effect.map(
      (json) =>
        `import { Schema } from "effect";\nimport { SongSchema } from "${SONG_MODULE}";\nexport const song = Schema.decodeSync(Schema.fromJsonString(SongSchema))(${quoted(json)});\n`,
    ),
  );
