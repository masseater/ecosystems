import { sortedRecord } from "@r_masseater/lint-host/collections";
import {
  Array as Arr,
  Effect,
  Option,
  Record as Rec,
  Schema,
  Stream,
  String as Str,
  pipe,
} from "effect";
import { Csv } from "effect/encoding";

import type { StyleTable } from "#/presets/style-table.ts";

import { tokensOf } from "./chordonomicon.ts";

/**
 * Step for counting a transition or a song, and the shortest context length.
 * @hime5 fumx.genre-tables.one
 */
const ONE = 1;

/**
 * Starting count for a transition and for the number of songs read.
 * @hime5 fumx.genre-tables.none
 */
const NONE = 0;

/**
 * Pseudo-genre that collects every song, building the table over the whole corpus.
 * @hime5 fumx.genre-tables.all-genres
 */
const ALL = "all";

/**
 * Corpus name that every built table's title starts with.
 * @hime5 fumx.genre-tables.corpus-name
 */
const NAME = "Chordonomicon";

/**
 * CSV column of the corpus holding a song's chord string.
 * @hime5 fumx.genre-tables.chords-column
 */
const CHORDS = "chords";

/**
 * CSV column of the corpus holding a song's main genre.
 * @hime5 fumx.genre-tables.genre-column
 */
const GENRE = "main_genre";

/**
 * Dataset page recorded as the source of every generated style table.
 * @hime5 fumx.genre-tables.chordonomicon-source
 */
export const CHORDONOMICON_SOURCE = "https://huggingface.co/datasets/ailsntua/Chordonomicon";

/** Alias of the tagged error constructor so the class below can declare a branded failure. */
const taggedError = Schema.TaggedError;

export class UnreadableCorpus extends taggedError<
  UnreadableCorpus,
  { readonly brand: unique symbol }
>()("UnreadableCorpus", { message: Schema.String }, { identifier: "UnreadableCorpus" }) {}

/** Markov order and minimum transition count that bound a generated table's size. */
export interface TableLimits {
  readonly order: number;
  readonly minCount: number;
}

/** A style table built from the songs of one genre. */
export interface GenreTable {
  readonly genre: string;
  readonly table: StyleTable;
}

/** Number of songs read and the table built for the whole corpus and each genre. */
export interface GenreTables {
  readonly songs: number;
  readonly tables: readonly GenreTable[];
}

/** Mutable count of one context-to-next-chord transition. */
interface Cell {
  count: number;
}

/** Titles a table by the corpus name, adding the genre unless it covers all songs. */
const nameOf = (genre: string): string =>
  pipe(
    genre,
    Option.liftPredicate((name) => name !== ALL),
    Option.match({ onNone: () => NAME, onSome: (name) => `${NAME} ${name}` }),
  );

/** Accumulates chord transitions per genre and turns them into style tables. */
interface Counter {
  readonly add: (genre: string, tokens: readonly string[]) => void;
  readonly tableOf: (genre: string) => GenreTable;
  readonly genres: () => readonly string[];
}

/**
 * Builds a transition counter that keeps contexts up to the Markov order and drops rare
 * transitions.
 */
const counterOf = (limits: TableLimits): Counter => {
  const counts = new Map<string, Map<string, Map<string, Cell>>>();
  const add = (genre: string, tokens: readonly string[]): void => {
    const contexts = counts.getOrInsertComputed(genre, () => new Map());
    for (const index of Arr.drop(Arr.fromIterable(tokens.keys()), ONE)) {
      const next = Arr.getUnsafe(tokens, index);
      for (const length of Arr.range(ONE, Math.min(limits.order, index))) {
        const context = Arr.join(tokens.slice(index - length, index), " ");
        const following = contexts.getOrInsertComputed(context, () => new Map());
        following.getOrInsertComputed(next, () => ({ count: NONE })).count += ONE;
      }
    }
  };
  const keptOf = (
    following: ReadonlyMap<string, Readonly<Cell>>,
  ): Readonly<Record<string, number>> =>
    sortedRecord(
      pipe(
        Arr.fromIterable(following),
        Arr.filter(([, cell]) => cell.count >= limits.minCount),
        Arr.map(([next, cell]) => [next, cell.count] as const),
      ),
    );
  const contextsOf = (genre: string): readonly (readonly [string, Map<string, Cell>])[] =>
    Arr.fromIterable(counts.get(genre) ?? new Map<string, Map<string, Cell>>());
  const tableOf = (genre: string): GenreTable => ({
    genre,
    table: {
      name: nameOf(genre),
      source: CHORDONOMICON_SOURCE,
      order: limits.order,
      transitions: sortedRecord(
        pipe(
          contextsOf(genre),
          Arr.map(([context, following]) => [context, keptOf(following)] as const),
          Arr.filter(([, following]) => !Rec.isEmptyRecord(following)),
        ),
      ),
    },
  });
  const genres = (): readonly string[] =>
    pipe(
      Arr.fromIterable(counts.keys()),
      Arr.filter((genre) => genre !== ALL),
      Arr.sortBy(Str.Order),
    );
  return { add, tableOf, genres };
};

/**
 * Streams the Chordonomicon CSV and builds a chord transition style table for the whole corpus and
 * each genre.
 */
export const genreTablesOf = Effect.fn("genreTablesOf")(function* genreTablesOf<Failure>(
  bytes: Stream.Stream<Uint8Array, Failure>,
  limits: TableLimits,
) {
  const counter = counterOf(limits);
  const record = (row: Readonly<Record<string, string>>): void => {
    const tokens = tokensOf(
      pipe(
        Rec.get(row, CHORDS),
        Option.getOrElse(() => ""),
      ),
    );
    counter.add(ALL, tokens);
    for (const genre of Option.toArray(Rec.get(row, GENRE))) {
      if (genre !== "") {
        counter.add(genre, tokens);
      }
    }
  };
  const songs = yield* pipe(
    bytes,
    Stream.pipeThroughChannel(Csv.decode({ headers: true })),
    Stream.mapError((cause) => UnreadableCorpus.make({ message: String(cause) })),
    Stream.runFold(
      () => NONE,
      (seen: number, row: Readonly<Record<string, string>>): number => {
        record(row);
        return seen + ONE;
      },
    ),
  );
  return {
    songs,
    tables: pipe([ALL, ...counter.genres()], Arr.map(counter.tableOf)),
  } satisfies GenreTables;
});
