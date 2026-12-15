import { NodeFileSystem } from "@effect/platform-node-shared";
import { expect, layer } from "@effect/vitest";
import { readSong } from "@r_masseater/fumx";
import type { Note, SourceIssue } from "@r_masseater/fumx";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Order,
  Predicate,
  String as Str,
  Schema,
  pipe,
} from "effect";
import type { PlatformError } from "effect/PlatformError";

import { BROKEN_PROBLEM, BROKEN_SONG, RANGE } from "./read-songs.test.fixture.ts";

/** @hime5 fumx.test.skill-tasks.read-songs.here */
const HERE = new URL("../../../tests/skills/read-songs/", import.meta.url).pathname;

/** @hime5 fumx.test.skill-tasks.read-songs.output */
const OUTPUT = Config.option(Config.String("FUMX_TASK_OUTPUT"));

/** @hime5 fumx.test.skill-tasks.read-songs.melody-range */
type MelodyRange = (file: string) => unknown;

/** @hime5 fumx.test.skill-tasks.read-songs.read-text */
type ReadText = (path: string) => Effect.Effect<string, PlatformError>;

/** @hime5 fumx.test.skill-tasks.read-songs.read */
type Read = (readText: ReadText, entry: string) => ReadText;

const taggedError = Schema.TaggedError;

class UnreadableSong extends taggedError<UnreadableSong, { readonly brand: unique symbol }>()(
  "UnreadableSong",
  { message: Schema.String },
) {}

const isMelodyRange = (value: unknown): value is MelodyRange => Predicate.isFunction(value);

/** @hime5 fumx.test.skill-tasks.read-songs.by-pitch */
const byPitch = Order.mapInput(Order.Number, (note: Note) => note.midi);

const issueLine = (issue: SourceIssue): string =>
  `${issue.path}:${String(issue.line)}:${String(issue.column)} ${issue.message}`;

const spellingOf = (note: Option.Option<Note>): string =>
  Option.match(note, { onNone: () => "", onSome: (found) => found.spelling });

const rangeIn = Effect.fn("rangeIn")(function* rangeIn(read: Read, file: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const readText: ReadText = (path) => fileSystem.readFileString(path);
  const source = yield* readSong({ path: file, read: read(readText, file) });
  if (source.status === "invalid") {
    const lines = pipe(source.issues, Arr.map(issueLine), Arr.join("\n"));
    return yield* UnreadableSong.make({ message: lines });
  }
  const melodic = pipe(
    source.song.tracks,
    Arr.filter((track) => Option.exists(track.role, (role) => role === "melody")),
    Arr.map((track) => track.name),
  );
  const played = pipe(
    source.song.notes,
    Arr.filter((note) => Arr.contains(melodic, note.track)),
  );
  const notes = Arr.sort(played, byPitch);
  return { low: spellingOf(Arr.head(notes)), high: spellingOf(Arr.last(notes)) };
});

const rangeWith =
  (read: Read): MelodyRange =>
  (file) =>
    Effect.runPromise(rangeIn(read, file).pipe(Effect.provide(NodeFileSystem.layer)));

/** @hime5 fumx.test.skill-tasks.read-songs.expected-range */
const expectedRange = rangeWith((readText) => readText);

/** @hime5 fumx.test.skill-tasks.read-songs.entry-only-range */
const entryOnlyRange = rangeWith(
  (readText, entry): ReadText =>
    () =>
      readText(entry),
);

const exportedRange =
  (loaded: unknown): MelodyRange =>
  (file) => {
    if (Predicate.hasProperty(loaded, "melodyRange") && isMelodyRange(loaded.melodyRange)) {
      return loaded.melodyRange(file);
    }
    return Promise.reject(UnreadableSong.make({ message: "melody.ts exports no melodyRange" }));
  };

const messageOf = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
};

const settled = (attempt: () => unknown): Effect.Effect<unknown> =>
  Effect.tryPromise({ try: () => Promise.resolve(attempt()), catch: messageOf }).pipe(
    Effect.match({
      onFailure: (message): unknown => message,
      onSuccess: (found): unknown => found,
    }),
  );

const grade = Effect.fn("grade")(function* grade(melodyRange: MelodyRange) {
  const range = yield* settled(() => melodyRange(`${HERE}start/songs/main.fumx`));
  const fileSystem = yield* FileSystem.FileSystem;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.writeFileString(`${directory}/broken.fumx`, BROKEN_SONG);
  const broken = yield* settled(() => melodyRange(`${directory}/broken.fumx`));
  return { range, broken: Str.isString(broken) && Str.includes(BROKEN_PROBLEM)(broken) };
});

/** @hime5 fumx.test.skill-tasks.read-songs.passing */
const PASSING = { range: RANGE, broken: true };

layer(NodeFileSystem.layer)("skill task: read-songs", (it) => {
  it.effect("accepts a reader that reads every path it is given", () =>
    Effect.gen(function* correct() {
      const graded = yield* grade(expectedRange);

      expect(graded).toStrictEqual(PASSING);
    }),
  );

  it.effect("rejects a reader that answers every path with the entry file", () =>
    Effect.gen(function* entryOnly() {
      const graded = yield* grade(entryOnlyRange);

      expect(graded).not.toStrictEqual(PASSING);
      expect(graded.range).toContain("Could not resolve reference to Exportable named 'piano'");
    }),
  );

  it.effect("grades melody.ts under FUMX_TASK_OUTPUT when it is set", () =>
    Effect.gen(function* output() {
      const directory = yield* OUTPUT;
      for (const found of Option.toArray(directory)) {
        const loaded = yield* Effect.promise((): Promise<unknown> => import(`${found}/melody.ts`));
        const graded = yield* grade(exportedRange(loaded));

        expect(graded).toStrictEqual(PASSING);
      }
    }),
  );
});
