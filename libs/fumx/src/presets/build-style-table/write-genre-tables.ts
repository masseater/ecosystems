import {
  Clock,
  Console,
  Effect,
  FileSystem,
  Path,
  Record as Rec,
  Schema,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { CHORDONOMICON_SOURCE, genreTablesOf } from "./genre-tables.ts";
import type { GenreTable } from "./genre-tables.ts";

/**
 * Download address of the Chordonomicon song dataset on its hosting page.
 * @hime5 fumx.write-genre-tables.csv-url
 */
const CSV_URL = `${CHORDONOMICON_SOURCE}/resolve/main/chordonomicon_v2.csv`;

/**
 * File the downloaded dataset is kept under in the cache, so a later run skips the download.
 * @hime5 fumx.write-genre-tables.csv-name
 */
const CSV_NAME = "chordonomicon_v2.csv";

/**
 * Longest chord context counted and fewest occurrences a change needs to enter the published genre
 * tables.
 * @hime5 fumx.write-genre-tables.limits
 */
const LIMITS = { order: 3, minCount: 20 };

/** Serializes a chord table as JSON text for writing to disk. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Names the JSON file a genre's table is written to, lowercased with spaces turned into dashes. */
export const genreFileOf = (genre: string): string =>
  `${pipe(genre, Str.toLowerCase, Str.replaceAll(" ", "-"))}.json`;

/**
 * Fetches the Chordonomicon CSV into the cache unless it is already there, writing to a partial
 * file first so an interrupted download is never mistaken for a complete one.
 */
const download = Effect.fn("downloadChordonomicon")(function* download(target: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  if (yield* fileSystem.exists(target)) {
    return;
  }
  const client = yield* HttpClient.HttpClient;
  const response = yield* client
    .get(CSV_URL)
    .pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));
  yield* Stream.run(response.stream, fileSystem.sink(`${target}.part`));
  yield* fileSystem.rename(`${target}.part`, target);
});

/**
 * Writes one genre's chord table as JSON into the cache and logs how many contexts and bytes it
 * holds.
 */
const writeTable = Effect.fn("writeGenreTable")(function* writeTable(
  cache: string,
  { genre, table }: GenreTable,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* encodeJson(table);
  yield* fileSystem.writeFileString(path.join(cache, genreFileOf(genre)), `${text}\n`);
  const contexts = Rec.keys(table.transitions).length;
  yield* Console.log(`${table.name}: ${String(contexts)} contexts, ${String(text.length)} bytes`);
});

/**
 * Downloads the Chordonomicon dataset, builds a chord transition table per main genre and writes
 * them all into the cache folder, reporting the song count and elapsed time.
 * @internal
 */
export const writeGenreTables = Effect.fn("fumx.lint.write-genre-tables")(
  function* writeGenreTables(cache: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const started = yield* Clock.currentTimeMillis;
    yield* fileSystem.makeDirectory(cache, { recursive: true });
    const csv = path.join(cache, CSV_NAME);
    yield* download(csv);
    const built = yield* genreTablesOf(fileSystem.stream(csv), LIMITS);
    yield* Effect.forEach(built.tables, (table) => writeTable(cache, table), { concurrency: 1 });
    const finished = yield* Clock.currentTimeMillis;
    yield* Console.log(`${String(built.songs)} songs, ${String(finished - started)}ms`);
  },
);
